package com.cinemax.backgrounddownload

import android.app.DownloadManager
import android.content.Context
import android.database.Cursor
import android.net.Uri
import android.os.Environment
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class CinemaxBackgroundDownloadModule : Module() {
  private val context: Context
    get() = requireNotNull(appContext.reactContext) { "Cinemax background download requires an Android context" }

  override fun definition() = ModuleDefinition {
    Name("CinemaxBackgroundDownload")

    AsyncFunction("setNotificationsEnabled") { enabled: Boolean ->
      context.getSharedPreferences(DownloadMetadata.PREFERENCES, Context.MODE_PRIVATE)
        .edit()
        .putBoolean(DownloadMetadata.NOTIFICATIONS_ENABLED, enabled)
        .commit()
      Unit
    }

    AsyncFunction("getDownloadIdForRecord") { recordId: String ->
      val id = context.getSharedPreferences(DownloadMetadata.PREFERENCES, Context.MODE_PRIVATE)
        .getLong(DownloadMetadata.recordIdKey(recordId), -1L)
      if (id > 0L) id.toDouble() else null
    }

    AsyncFunction("clearDownloadRecordMapping") { recordId: String ->
      context.getSharedPreferences(DownloadMetadata.PREFERENCES, Context.MODE_PRIVATE)
        .edit()
        .remove(DownloadMetadata.recordIdKey(recordId))
        .commit()
      Unit
    }

    AsyncFunction("startDownload") { options: Map<String, Any?> ->
      val url = options["url"]?.toString()?.trim().orEmpty()
      require(url.isNotEmpty()) { "A download URL is required" }
      val filename = options["filename"]?.toString()?.trim().orEmpty().ifEmpty { "cinemax-video.mp4" }
      val title = options["title"]?.toString()?.trim().orEmpty().ifEmpty { "Cinemax download" }
      val description = options["description"]?.toString()?.trim().orEmpty().ifEmpty { "Downloading for offline viewing" }
      val completionUrl = options["completionUrl"]?.toString()?.trim().orEmpty()
      val recordId = options["recordId"]?.toString()?.trim().orEmpty()
      val notificationsEnabled = options["notificationsEnabled"] as? Boolean
      val manager = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
      val request = DownloadManager.Request(Uri.parse(url))
        .setTitle(title)
        .setDescription(description)
        .setMimeType("video/mp4")
        .setNotificationVisibility(DownloadManager.Request.VISIBILITY_HIDDEN)
        .setAllowedOverMetered(true)
        .setAllowedOverRoaming(true)
        .setDestinationInExternalFilesDir(context, Environment.DIRECTORY_DOWNLOADS, filename)

      @Suppress("UNCHECKED_CAST")
      val headers = options["headers"] as? Map<String, Any?> ?: emptyMap()
      headers.forEach { (key, value) ->
        val headerValue = value?.toString()?.trim().orEmpty()
        if (key.isNotBlank() && headerValue.isNotBlank()) request.addRequestHeader(key, headerValue)
      }
      val id = manager.enqueue(request)
      if (completionUrl.isNotEmpty() || recordId.isNotEmpty() || notificationsEnabled != null) {
        val metadata = context.getSharedPreferences(DownloadMetadata.PREFERENCES, Context.MODE_PRIVATE).edit()
        if (notificationsEnabled != null) metadata.putBoolean(DownloadMetadata.NOTIFICATIONS_ENABLED, notificationsEnabled)
        if (completionUrl.isNotEmpty()) {
          metadata.putString(DownloadMetadata.completionUrlKey(id), completionUrl)
          metadata.putString(DownloadMetadata.titleKey(id), title)
        }
        if (recordId.isNotEmpty()) metadata.putLong(DownloadMetadata.recordIdKey(recordId), id)
        metadata.commit()
      }
      mapOf("id" to id.toDouble())
    }

    AsyncFunction("getStatus") { id: Double ->
      val manager = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
      val cursor = manager.query(DownloadManager.Query().setFilterById(id.toLong()))
      cursor.use { readStatus(manager, it, id.toLong()) }
    }

    AsyncFunction("cancelDownload") { id: Double ->
      val manager = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
      val downloadId = id.toLong()
      manager.remove(downloadId)
      context.getSharedPreferences(DownloadMetadata.PREFERENCES, Context.MODE_PRIVATE)
        .edit()
        .remove(DownloadMetadata.completionUrlKey(downloadId))
        .remove(DownloadMetadata.titleKey(downloadId))
        .apply()
      Unit
    }
  }

  private fun readStatus(manager: DownloadManager, cursor: Cursor?, id: Long): Map<String, Any> {
    if (cursor == null || !cursor.moveToFirst()) {
      return mapOf("id" to id.toDouble(), "status" to "unknown", "downloadedBytes" to 0.0, "totalBytes" to 0.0, "localUri" to "", "reason" to "Download record not found")
    }
    val status = cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS))
    val reason = cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_REASON))
    val downloaded = cursor.getLong(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR))
    val total = cursor.getLong(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES))
    val columnUri = cursor.getString(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_LOCAL_URI)) ?: ""
    val localUri = if (status == DownloadManager.STATUS_SUCCESSFUL) {
      managerUri(id, columnUri)
    } else columnUri
    val label = when (status) {
      DownloadManager.STATUS_PENDING -> "pending"
      DownloadManager.STATUS_RUNNING -> "running"
      DownloadManager.STATUS_PAUSED -> "paused"
      DownloadManager.STATUS_SUCCESSFUL -> "completed"
      DownloadManager.STATUS_FAILED -> "failed"
      else -> "unknown"
    }
    return mapOf("id" to id.toDouble(), "status" to label, "downloadedBytes" to downloaded.toDouble(), "totalBytes" to total.toDouble(), "localUri" to localUri, "reason" to reason.toString())
  }

  private fun managerUri(id: Long, fallback: String): String {
    return try {
      manager.getUriForDownloadedFile(id)?.toString() ?: fallback
    } catch (_: Exception) {
      fallback
    }
  }
}
