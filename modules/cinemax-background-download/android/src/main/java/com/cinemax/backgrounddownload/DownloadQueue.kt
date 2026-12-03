package com.cinemax.backgrounddownload

import android.app.DownloadManager
import android.content.Context
import android.net.Uri
import android.os.Environment
import org.json.JSONArray
import org.json.JSONObject

/**
 * A small, app-private FIFO above DownloadManager. DownloadManager continues the active
 * transfer independently of the JS process; the completion receiver advances this queue.
 */
internal object DownloadQueue {
  @Synchronized
  fun enqueue(context: Context, options: Map<String, Any?>): Long? {
    val preferences = context.getSharedPreferences(DownloadMetadata.PREFERENCES, Context.MODE_PRIVATE)
    val queue = readQueue(preferences)
    val item = toJson(options)
    val recordId = item.optString("recordId", "")

    val activeId = preferences.getLong(DownloadMetadata.ACTIVE_QUEUE_DOWNLOAD_ID, -1L)
    val mappedId = preferences.getLong(DownloadMetadata.recordIdKey(recordId), -1L)
    if (recordId.isNotEmpty() && activeId > 0L && activeId == mappedId) return activeId
    if (recordId.isNotEmpty() && containsRecord(queue, recordId)) return null
    queue.put(item)
    check(preferences.edit().putString(DownloadMetadata.QUEUE_ITEMS, queue.toString()).commit()) {
      "Could not save the download queue"
    }

    val startedId = startNext(context)
    if (recordId.isEmpty()) return startedId
    val mappedIdAfterStart = preferences.getLong(DownloadMetadata.recordIdKey(recordId), -1L)
    return startedId?.takeIf { it == mappedIdAfterStart }
  }

  @Synchronized
  fun startNext(context: Context): Long? {
    val preferences = context.getSharedPreferences(DownloadMetadata.PREFERENCES, Context.MODE_PRIVATE)
    val manager = context.getSystemService(Context.DOWNLOAD_SERVICE) as? DownloadManager ?: return null
    val activeId = preferences.getLong(DownloadMetadata.ACTIVE_QUEUE_DOWNLOAD_ID, -1L)
    if (activeId > 0L) {
      when (queryStatus(manager, activeId)) {
        DownloadManager.STATUS_PENDING,
        DownloadManager.STATUS_RUNNING,
        DownloadManager.STATUS_PAUSED -> return null
        else -> preferences.edit().remove(DownloadMetadata.ACTIVE_QUEUE_DOWNLOAD_ID).commit()
      }
    }

    val queue = readQueue(preferences)
    if (queue.length() == 0) return null
    val item = queue.optJSONObject(0) ?: run {
      queue.remove(0)
      preferences.edit().putString(DownloadMetadata.QUEUE_ITEMS, queue.toString()).commit()
      return startNext(context)
    }
    val url = item.optString("url", "").trim()
    if (url.isEmpty()) {
      queue.remove(0)
      preferences.edit().putString(DownloadMetadata.QUEUE_ITEMS, queue.toString()).commit()
      return startNext(context)
    }

    val filename = item.optString("filename", "cinemax-download.bin").trim().ifEmpty { "cinemax-download.bin" }
    val title = item.optString("title", "Cinemax download").trim().ifEmpty { "Cinemax download" }
    val description = item.optString("description", "Downloading for offline viewing").trim().ifEmpty { "Downloading for offline viewing" }
    val mimeType = when {
      filename.endsWith(".mp4", ignoreCase = true) -> "video/mp4"
      filename.endsWith(".vtt", ignoreCase = true) -> "text/vtt"
      filename.endsWith(".srt", ignoreCase = true) -> "application/x-subrip"
      else -> "application/octet-stream"
    }
    val request = DownloadManager.Request(Uri.parse(url))
      .setTitle(title)
      .setDescription(description)
      .setMimeType(mimeType)
      .setNotificationVisibility(DownloadManager.Request.VISIBILITY_HIDDEN)
      .setAllowedOverMetered(item.optBoolean("allowMetered", true))
      .setAllowedOverRoaming(item.optBoolean("allowRoaming", true))
      .setDestinationInExternalFilesDir(context, Environment.DIRECTORY_DOWNLOADS, filename)

    val headers = item.optJSONObject("headers")
    if (headers != null) {
      val keys = headers.keys()
      while (keys.hasNext()) {
        val key = keys.next()
        val value = headers.optString(key, "").trim()
        if (key.isNotBlank() && value.isNotBlank()) request.addRequestHeader(key, value)
      }
    }

    val downloadId = manager.enqueue(request)
    queue.remove(0)
    val recordId = item.optString("recordId", "").trim()
    val completionUrl = item.optString("completionUrl", "").trim()
    val edit = preferences.edit()
      .putLong(DownloadMetadata.ACTIVE_QUEUE_DOWNLOAD_ID, downloadId)
      .putString(DownloadMetadata.QUEUE_ITEMS, queue.toString())
      .putString(DownloadMetadata.titleKey(downloadId), title)
      .putBoolean(DownloadMetadata.notificationKey(downloadId), item.optBoolean("notificationsEnabled", false))
    if (recordId.isNotEmpty()) edit.putLong(DownloadMetadata.recordIdKey(recordId), downloadId)
    if (completionUrl.isNotEmpty()) edit.putString(DownloadMetadata.completionUrlKey(downloadId), completionUrl)
    if (!edit.commit()) {
      manager.remove(downloadId)
      throw IllegalStateException("Could not persist the active download")
    }
    return downloadId
  }

  @Synchronized
  fun removeQueuedRecord(context: Context, recordId: String) {
    if (recordId.isBlank()) return
    val preferences = context.getSharedPreferences(DownloadMetadata.PREFERENCES, Context.MODE_PRIVATE)
    val source = readQueue(preferences)
    val remaining = JSONArray()
    for (index in 0 until source.length()) {
      val item = source.optJSONObject(index) ?: continue
      if (item.optString("recordId", "") != recordId) remaining.put(item)
    }
    preferences.edit()
      .remove(DownloadMetadata.recordIdKey(recordId))
      .putString(DownloadMetadata.QUEUE_ITEMS, remaining.toString())
      .commit()
  }

  @Synchronized
  fun cancel(context: Context, downloadId: Long) {
    val manager = context.getSystemService(Context.DOWNLOAD_SERVICE) as? DownloadManager ?: return
    manager.remove(downloadId)
    val preferences = context.getSharedPreferences(DownloadMetadata.PREFERENCES, Context.MODE_PRIVATE)
    val wasActive = preferences.getLong(DownloadMetadata.ACTIVE_QUEUE_DOWNLOAD_ID, -1L) == downloadId
    val edit = preferences.edit()
      .remove(DownloadMetadata.completionUrlKey(downloadId))
      .remove(DownloadMetadata.titleKey(downloadId))
      .remove(DownloadMetadata.notificationKey(downloadId))
    if (wasActive) edit.remove(DownloadMetadata.ACTIVE_QUEUE_DOWNLOAD_ID)
    edit.commit()
    if (wasActive) startNext(context)
  }

  private fun toJson(options: Map<String, Any?>): JSONObject {
    val item = JSONObject()
    listOf("url", "filename", "title", "description", "completionUrl", "recordId").forEach { key ->
      options[key]?.toString()?.let { item.put(key, it) }
    }
    item.put("notificationsEnabled", options["notificationsEnabled"] as? Boolean ?: false)
    item.put("allowMetered", true)
    item.put("allowRoaming", true)
    val headers = JSONObject()
    val values = options["headers"] as? Map<*, *> ?: emptyMap<Any, Any>()
    values.forEach { (key, value) ->
      val headerName = key?.toString()?.trim().orEmpty()
      val headerValue = value?.toString()?.trim().orEmpty()
      if (headerName.isNotEmpty() && headerValue.isNotEmpty()) headers.put(headerName, headerValue)
    }
    item.put("headers", headers)
    return item
  }

  private fun readQueue(preferences: android.content.SharedPreferences): JSONArray {
    return runCatching { JSONArray(preferences.getString(DownloadMetadata.QUEUE_ITEMS, "[]")) }
      .getOrElse { JSONArray() }
  }

  private fun containsRecord(queue: JSONArray, recordId: String): Boolean {
    for (index in 0 until queue.length()) {
      if (queue.optJSONObject(index)?.optString("recordId", "") == recordId) return true
    }
    return false
  }

  private fun queryStatus(manager: DownloadManager, downloadId: Long): Int? {
    val cursor = manager.query(DownloadManager.Query().setFilterById(downloadId)) ?: return null
    return cursor.use {
      if (!it.moveToFirst()) null
      else it.getInt(it.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS))
    }
  }
}
