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

    AsyncFunction("startDownload") { options: Map<String, Any?> ->
      val url = options["url"]?.toString()?.trim().orEmpty()
      require(url.isNotEmpty()) { "A download URL is required" }
      val filename = options["filename"]?.toString()?.trim().orEmpty().ifEmpty { "cinemax-video.mp4" }
      val title = options["title"]?.toString()?.trim().orEmpty().ifEmpty { "Cinemax download" }
      val description = options["description"]?.toString()?.trim().orEmpty().ifEmpty { "Downloading for offline viewing" }
      val showNotification = options["showNotification"] as? Boolean ?: true
      val manager = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
      val request = DownloadManager.Request(Uri.parse(url))
        .setTitle(title)
        .setDescription(description)
        .setMimeType("video/mp4")
        .setNotificationVisibility(if (showNotification) DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED else DownloadManager.Request.VISIBILITY_HIDDEN)
        .setAllowedOverMetered(true)
        .setAllowedOverRoaming(true)
        .setDestinationInExternalFilesDir(context, Environment.DIRECTORY_DOWNLOADS, filename)

      @Suppress("UNCHECKED_CAST")
      val headers = options["headers"] as? Map<String, Any?> ?: emptyMap()
      headers.forEach { (key, value) ->
        val headerValue = value?.toString()?.trim().orEmpty()
        if (key.isNotBlank() && headerValue.isNotBlank()) request.addRequestHeader(key, headerValue)
      }
      mapOf("id" to manager.enqueue(request).toDouble())
    }

    AsyncFunction("getStatus") { id: Double ->
      val manager = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
      val cursor = manager.query(DownloadManager.Query().setFilterById(id.toLong()))
      cursor.use { readStatus(manager, it, id.toLong()) }
    }

    AsyncFunction("cancelDownload") { id: Double ->
      val manager = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
      manager.remove(id.toLong())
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
