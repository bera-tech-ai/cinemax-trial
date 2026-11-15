package com.cinemax.backgrounddownload

import android.app.DownloadManager
import android.content.Context
import android.database.Cursor
import android.net.Uri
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
      DownloadQueue.startNext(context)
      val id = context.getSharedPreferences(DownloadMetadata.PREFERENCES, Context.MODE_PRIVATE)
        .getLong(DownloadMetadata.recordIdKey(recordId), -1L)
      if (id > 0L) id.toDouble() else null
    }

    AsyncFunction("clearDownloadRecordMapping") { recordId: String ->
      DownloadQueue.removeQueuedRecord(context, recordId)
      Unit
    }

    AsyncFunction("startDownload") { options: Map<String, Any?> ->
      val url = options["url"]?.toString()?.trim().orEmpty()
      require(url.isNotEmpty()) { "A download URL is required" }
      val downloadId = DownloadQueue.enqueue(context, options)
      mapOf("id" to downloadId?.toDouble())
    }

    AsyncFunction("getStatus") { id: Double ->
      val manager = context.getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
      val cursor = manager.query(DownloadManager.Query().setFilterById(id.toLong()))
      cursor.use { readStatus(manager, it, id.toLong()) }
    }

    AsyncFunction("cancelDownload") { id: Double ->
      DownloadQueue.cancel(context, id.toLong())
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
      managerUri(manager, id, columnUri)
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

  private fun managerUri(manager: DownloadManager, id: Long, fallback: String): String {
    return try {
      manager.getUriForDownloadedFile(id)?.toString() ?: fallback
    } catch (_: Exception) {
      fallback
    }
  }
}
