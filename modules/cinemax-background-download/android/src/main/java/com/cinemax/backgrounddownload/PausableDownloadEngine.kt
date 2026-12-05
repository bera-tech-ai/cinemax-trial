package com.cinemax.backgrounddownload

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.net.Uri
import android.os.Build
import android.os.Environment
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import okhttp3.Call
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit

/**
 * A pausable download engine that replaces the DownloadManager-based queue.
 *
 * Android's DownloadManager offers no pause/resume API, so transfers run here
 * on OkHttp inside a foreground service (DownloadService). Pause keeps the
 * partial file on disk; resume continues with an HTTP Range request from the
 * exact byte the file already holds. One transfer runs at a time (FIFO),
 * matching the queue semantics the app was built around. All state is kept in
 * SharedPreferences plus the partial files themselves, so progress survives
 * process death and is reconciled when the app returns.
 */
internal object PausableDownloadEngine {
  const val STATUS_PENDING = "pending"
  const val STATUS_RUNNING = "running"
  const val STATUS_PAUSED = "paused"
  const val STATUS_COMPLETED = "completed"
  const val STATUS_FAILED = "failed"

  private const val CHANNEL_ID = "cinemax-downloads"
  private const val FOREGROUND_NOTIFICATION_ID = 7801
  private const val FIRST_ID = 1_000_000L

  private val client: OkHttpClient = OkHttpClient.Builder()
    .connectTimeout(30, TimeUnit.SECONDS)
    .readTimeout(60, TimeUnit.SECONDS)
    .writeTimeout(30, TimeUnit.SECONDS)
    .build()

  @Volatile var workerAlive: Boolean = false
  private val pauseRequests = ConcurrentHashMap.newKeySet<Long>()
  private val cancelRequests = ConcurrentHashMap.newKeySet<Long>()
  private val activeCalls = ConcurrentHashMap<Long, Call>()

  private fun preferences(context: Context): SharedPreferences =
    context.getSharedPreferences(DownloadMetadata.PREFERENCES, Context.MODE_PRIVATE)

  fun downloadDir(context: Context): File {
    val external = context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS)
    val dir = external ?: File(context.filesDir, "Downloads")
    if (!dir.exists()) dir.mkdirs()
    return dir
  }

  fun fileFor(context: Context, id: Long): File? {
    val preferences = preferences(context)
    val filename = preferences.getString(DownloadMetadata.filenameKey(id), null) ?: return null
    return File(downloadDir(context), filename)
  }

  // ---------------------------------------------------------------- queue --

  @Synchronized
  fun enqueue(context: Context, options: Map<String, Any?>): Long? {
    val preferences = preferences(context)
    val recordId = options["recordId"]?.toString()?.trim().orEmpty()
    if (recordId.isNotEmpty()) {
      val existingId = preferences.getLong(DownloadMetadata.recordIdKey(recordId), -1L)
      if (existingId > 0L) {
        val existingStatus = preferences.getString(DownloadMetadata.statusKey(existingId), null)
        if (existingStatus == STATUS_PENDING || existingStatus == STATUS_RUNNING || existingStatus == STATUS_PAUSED) {
          return existingId
        }
      }
    }

    val url = options["url"]?.toString()?.trim().orEmpty()
    if (url.isEmpty()) return null
    val filename = options["filename"]?.toString()?.trim().orEmpty().ifEmpty { "cinemax-download.bin" }
    val title = options["title"]?.toString()?.trim().orEmpty().ifEmpty { "Cinemax download" }
    val completionUrl = options["completionUrl"]?.toString()?.trim().orEmpty()
    val notificationsEnabled = options["notificationsEnabled"] as? Boolean ?: false

    val headers = JSONObject()
    val headerValues = options["headers"] as? Map<*, *> ?: emptyMap<Any, Any>()
    headerValues.forEach { (key, value) ->
      val name = key?.toString()?.trim().orEmpty()
      val headerValue = value?.toString()?.trim().orEmpty()
      if (name.isNotEmpty() && headerValue.isNotEmpty()) headers.put(name, headerValue)
    }

    val id = Math.max(preferences.getLong(DownloadMetadata.NEXT_ID, FIRST_ID), FIRST_ID)
    val item = JSONObject()
      .put("id", id)
      .put("url", url)
      .put("filename", filename)
      .put("title", title)
      .put("recordId", recordId)

    val queue = readQueue(preferences)
    queue.put(item)
    val edit = preferences.edit()
      .putLong(DownloadMetadata.NEXT_ID, id + 1)
      .putString(DownloadMetadata.QUEUE_ITEMS, queue.toString())
      .putString(DownloadMetadata.statusKey(id), STATUS_PENDING)
      .putString(DownloadMetadata.urlKey(id), url)
      .putString(DownloadMetadata.filenameKey(id), filename)
      .putString(DownloadMetadata.titleKey(id), title)
      .putString(DownloadMetadata.headersKey(id), headers.toString())
      .putBoolean(DownloadMetadata.notificationKey(id), notificationsEnabled)
      .remove(DownloadMetadata.reasonKey(id))
    if (recordId.isNotEmpty()) edit.putLong(DownloadMetadata.recordIdKey(recordId), id)
    if (completionUrl.isNotEmpty()) edit.putString(DownloadMetadata.completionUrlKey(id), completionUrl)
    check(edit.commit()) { "Could not save the download queue" }

    DownloadService.start(context)
    return id
  }

  @Synchronized
  fun removeQueuedRecord(context: Context, recordId: String) {
    if (recordId.isBlank()) return
    val preferences = preferences(context)
    val source = readQueue(preferences)
    val remaining = JSONArray()
    var removedId = -1L
    for (index in 0 until source.length()) {
      val item = source.optJSONObject(index) ?: continue
      if (item.optString("recordId", "") == recordId) removedId = item.optLong("id", -1L) else remaining.put(item)
    }
    val edit = preferences.edit()
      .remove(DownloadMetadata.recordIdKey(recordId))
      .putString(DownloadMetadata.QUEUE_ITEMS, remaining.toString())
    if (removedId > 0L && preferences.getString(DownloadMetadata.statusKey(removedId), null) == STATUS_PENDING) {
      edit.putString(DownloadMetadata.statusKey(removedId), STATUS_PAUSED)
    }
    edit.commit()
  }

  fun pause(context: Context, id: Long) {
    val preferences = preferences(context)
    val status = preferences.getString(DownloadMetadata.statusKey(id), null) ?: return
    if (status == STATUS_RUNNING) {
      pauseRequests.add(id)
      activeCalls[id]?.cancel()
    } else if (status == STATUS_PENDING) {
      synchronized(this) {
        val queue = readQueue(preferences)
        val remaining = JSONArray()
        for (index in 0 until queue.length()) {
          val item = queue.optJSONObject(index) ?: continue
          if (item.optLong("id", -1L) != id) remaining.put(item)
        }
        preferences.edit()
          .putString(DownloadMetadata.QUEUE_ITEMS, remaining.toString())
          .putString(DownloadMetadata.statusKey(id), STATUS_PAUSED)
          .commit()
      }
    }
  }

  fun resume(context: Context, id: Long) {
    val preferences = preferences(context)
    val status = preferences.getString(DownloadMetadata.statusKey(id), null) ?: return
    if (status != STATUS_PAUSED && status != STATUS_FAILED) return
    synchronized(this) {
      val queue = readQueue(preferences)
      var present = false
      for (index in 0 until queue.length()) {
        if (queue.optJSONObject(index)?.optLong("id", -1L) == id) present = true
      }
      if (!present) {
        val url = preferences.getString(DownloadMetadata.urlKey(id), "") ?: ""
        val filename = preferences.getString(DownloadMetadata.filenameKey(id), "cinemax-download.bin") ?: "cinemax-download.bin"
        val title = preferences.getString(DownloadMetadata.titleKey(id), "Cinemax download") ?: "Cinemax download"
        queue.put(JSONObject().put("id", id).put("url", url).put("filename", filename).put("title", title).put("recordId", ""))
      }
      preferences.edit()
        .putString(DownloadMetadata.QUEUE_ITEMS, queue.toString())
        .putString(DownloadMetadata.statusKey(id), STATUS_PENDING)
        .remove(DownloadMetadata.reasonKey(id))
        .commit()
    }
    DownloadService.start(context)
  }

  fun cancel(context: Context, id: Long) {
    val preferences = preferences(context)
    val status = preferences.getString(DownloadMetadata.statusKey(id), null)
    if (status == STATUS_RUNNING) {
      cancelRequests.add(id)
      activeCalls[id]?.cancel()
      return // The transfer loop cleans up its own state and file.
    }
    synchronized(this) {
      val queue = readQueue(preferences)
      val remaining = JSONArray()
      for (index in 0 until queue.length()) {
        val item = queue.optJSONObject(index) ?: continue
        if (item.optLong("id", -1L) != id) remaining.put(item)
      }
      preferences.edit().putString(DownloadMetadata.QUEUE_ITEMS, remaining.toString()).commit()
    }
    fileFor(context, id)?.delete()
    clearState(context, id, keepMapping = true)
  }

  fun status(context: Context, id: Long): Map<String, Any> {
    val preferences = preferences(context)
    val status = preferences.getString(DownloadMetadata.statusKey(id), null)
      ?: return mapOf(
        "id" to id.toDouble(), "status" to "unknown", "downloadedBytes" to 0.0,
        "totalBytes" to 0.0, "localUri" to "", "reason" to "Download record not found",
      )
    val file = fileFor(context, id)
    val downloaded = file?.let { if (it.exists()) it.length() else 0L } ?: 0L
    var total = preferences.getLong(DownloadMetadata.totalKey(id), 0L)
    if (status == STATUS_COMPLETED && total <= 0L) total = downloaded
    val localUri = if (status == STATUS_COMPLETED && file != null && file.exists()) Uri.fromFile(file).toString() else ""
    val reason = preferences.getString(DownloadMetadata.reasonKey(id), "") ?: ""
    return mapOf(
      "id" to id.toDouble(),
      "status" to status,
      "downloadedBytes" to downloaded.toDouble(),
      "totalBytes" to total.toDouble(),
      "localUri" to localUri,
      "reason" to reason,
    )
  }

  /** If the process died mid-transfer, the persisted status still says
   *  "running" but no worker exists — put the item back on the queue. */
  fun ensureRunning(context: Context) {
    if (workerAlive) return
    val preferences = preferences(context)
    val activeId = preferences.getLong(DownloadMetadata.ACTIVE_QUEUE_DOWNLOAD_ID, -1L)
    var needsService = readQueue(preferences).length() > 0
    if (activeId > 0L && preferences.getString(DownloadMetadata.statusKey(activeId), null) == STATUS_RUNNING) {
      synchronized(this) {
        val queue = readQueue(preferences)
        var present = false
        for (index in 0 until queue.length()) {
          if (queue.optJSONObject(index)?.optLong("id", -1L) == activeId) present = true
        }
        val edit = preferences.edit().remove(DownloadMetadata.ACTIVE_QUEUE_DOWNLOAD_ID)
        if (!present) {
          val url = preferences.getString(DownloadMetadata.urlKey(activeId), "") ?: ""
          val filename = preferences.getString(DownloadMetadata.filenameKey(activeId), "cinemax-download.bin") ?: "cinemax-download.bin"
          val title = preferences.getString(DownloadMetadata.titleKey(activeId), "Cinemax download") ?: "Cinemax download"
          val restored = JSONArray()
          restored.put(JSONObject().put("id", activeId).put("url", url).put("filename", filename).put("title", title).put("recordId", ""))
          for (index in 0 until queue.length()) restored.put(queue.optJSONObject(index))
          edit.putString(DownloadMetadata.QUEUE_ITEMS, restored.toString())
        }
        edit.putString(DownloadMetadata.statusKey(activeId), STATUS_PENDING).commit()
      }
      needsService = true
    }
    if (needsService) DownloadService.start(context)
  }

  private fun clearState(context: Context, id: Long, keepMapping: Boolean) {
    val preferences = preferences(context)
    val edit = preferences.edit()
      .remove(DownloadMetadata.statusKey(id))
      .remove(DownloadMetadata.urlKey(id))
      .remove(DownloadMetadata.filenameKey(id))
      .remove(DownloadMetadata.titleKey(id))
      .remove(DownloadMetadata.totalKey(id))
      .remove(DownloadMetadata.reasonKey(id))
      .remove(DownloadMetadata.headersKey(id))
      .remove(DownloadMetadata.notificationKey(id))
      .remove(DownloadMetadata.completionUrlKey(id))
    if (preferences.getLong(DownloadMetadata.ACTIVE_QUEUE_DOWNLOAD_ID, -1L) == id) {
      edit.remove(DownloadMetadata.ACTIVE_QUEUE_DOWNLOAD_ID)
    }
    edit.commit()
  }

  private fun readQueue(preferences: SharedPreferences): JSONArray =
    runCatching { JSONArray(preferences.getString(DownloadMetadata.QUEUE_ITEMS, "[]")) }.getOrElse { JSONArray() }

  // ------------------------------------------------------------- transfer --

  private sealed class Outcome {
    object Completed : Outcome()
    object Paused : Outcome()
    object Cancelled : Outcome()
    data class Failed(val reason: String) : Outcome()
  }

  /** Runs the queue until it is empty. Called on the service's worker thread. */
  fun runLoop(service: DownloadService) {
    val context: Context = service
    workerAlive = true
    ensureChannel(context)
    try {
      while (true) {
        val preferences = preferences(context)
        val item: JSONObject? = synchronized(this) {
          val queue = readQueue(preferences)
          val first = if (queue.length() == 0) null else queue.optJSONObject(0)
          if (first == null) {
            null
          } else {
            queue.remove(0)
            preferences.edit()
              .putString(DownloadMetadata.QUEUE_ITEMS, queue.toString())
              .putLong(DownloadMetadata.ACTIVE_QUEUE_DOWNLOAD_ID, first.optLong("id", -1L))
              .commit()
            first
          }
        }
        if (item == null) break
        val id = item.optLong("id", -1L)
        if (id <= 0L) continue
        val title = preferences.getString(DownloadMetadata.titleKey(id), null) ?: item.optString("title", "Cinemax download")
        service.showForeground(buildProgressNotification(context, title, 0, 0))
        preferences.edit().putString(DownloadMetadata.statusKey(id), STATUS_RUNNING).commit()
        val outcome = transfer(context, id, title) { downloaded, total ->
          service.showForeground(buildProgressNotification(context, title, downloaded, total))
        }
        when (outcome) {
          is Outcome.Completed -> {
            preferences.edit()
              .putString(DownloadMetadata.statusKey(id), STATUS_COMPLETED)
              .remove(DownloadMetadata.ACTIVE_QUEUE_DOWNLOAD_ID)
              .commit()
            postCompletionNotification(context, id, title)
          }
          is Outcome.Paused -> {
            pauseRequests.remove(id)
            cancelRequests.remove(id)
            preferences.edit()
              .putString(DownloadMetadata.statusKey(id), STATUS_PAUSED)
              .remove(DownloadMetadata.ACTIVE_QUEUE_DOWNLOAD_ID)
              .commit()
          }
          is Outcome.Cancelled -> {
            pauseRequests.remove(id)
            cancelRequests.remove(id)
            fileFor(context, id)?.delete()
            clearState(context, id, keepMapping = true)
          }
          is Outcome.Failed -> {
            preferences.edit()
              .putString(DownloadMetadata.statusKey(id), STATUS_FAILED)
              .putString(DownloadMetadata.reasonKey(id), outcome.reason)
              .remove(DownloadMetadata.ACTIVE_QUEUE_DOWNLOAD_ID)
              .commit()
          }
        }
      }
    } finally {
      workerAlive = false
      service.clearForeground()
      service.stopSelf()
    }
  }

  private fun transfer(context: Context, id: Long, title: String, onProgress: (Long, Long) -> Unit): Outcome {
    val preferences = preferences(context)
    val url = preferences.getString(DownloadMetadata.urlKey(id), "") ?: ""
    if (url.isEmpty()) return Outcome.Failed("Missing download URL")
    val file = fileFor(context, id) ?: return Outcome.Failed("Missing download filename")
    val headersJson = runCatching { JSONObject(preferences.getString(DownloadMetadata.headersKey(id), "{}")) }.getOrElse { JSONObject() }

    var retriedFresh = false
    var retryRequested = false
    while (true) {
      if (cancelRequests.remove(id)) return Outcome.Cancelled
      if (pauseRequests.remove(id)) return Outcome.Paused
      val existing = if (file.exists()) file.length() else 0L
      val builder = Request.Builder().url(url)
      val keys = headersJson.keys()
      while (keys.hasNext()) {
        val key = keys.next()
        builder.header(key, headersJson.optString(key, ""))
      }
      if (existing > 0L) builder.header("Range", "bytes=$existing-")

      val call = client.newCall(builder.build())
      activeCalls[id] = call
      try {
        call.execute().use { response ->
          val append: Boolean
          val total: Long
          when {
            response.code == 206 -> {
              val length = response.body?.contentLength() ?: -1L
              append = true
              total = if (length >= 0L) existing + length else preferences.getLong(DownloadMetadata.totalKey(id), 0L)
            }
            response.code == 200 -> {
              val length = response.body?.contentLength() ?: -1L
              append = false
              total = length
              if (existing > 0L && !retriedFresh) {
                // Server ignored the Range request; restart the file cleanly.
              }
            }
            response.code == 416 && existing > 0L -> {
              val knownTotal = preferences.getLong(DownloadMetadata.totalKey(id), 0L)
              return if (knownTotal > 0L && existing >= knownTotal) Outcome.Completed else {
                file.delete()
                retriedFresh = true
                return@use null
              }
            }
            else -> return Outcome.Failed("HTTP ${response.code}")
          }
          if (total > 0L) preferences.edit().putLong(DownloadMetadata.totalKey(id), total).commit()
          val body = response.body ?: return Outcome.Failed("Empty response body")
          val output = FileOutputStream(file, append)
          var lastNotifyAt = 0L
          try {
            body.byteStream().use { input ->
              val buffer = ByteArray(64 * 1024)
              while (true) {
                if (cancelRequests.contains(id)) return Outcome.Cancelled
                if (pauseRequests.contains(id)) return Outcome.Paused
                val read = input.read(buffer)
                if (read < 0) break
                output.write(buffer, 0, read)
                val now = System.currentTimeMillis()
                if (now - lastNotifyAt > 900L) {
                  lastNotifyAt = now
                  onProgress(file.length(), if (total > 0L) total else preferences.getLong(DownloadMetadata.totalKey(id), 0L))
                }
              }
            }
          } finally {
            output.flush()
            output.close()
          }
          val finalTotal = preferences.getLong(DownloadMetadata.totalKey(id), 0L)
          if (finalTotal > 0L && file.length() < finalTotal) {
            // Connection closed early: keep the partial file and continue
            // with a Range request instead of failing the whole download.
            if (cancelRequests.remove(id)) return Outcome.Cancelled
            if (pauseRequests.remove(id)) return Outcome.Paused
            retryRequested = true
            return@use null
          }
          onProgress(file.length(), file.length())
          return Outcome.Completed
        }
        // Reached via return@use paths (early-close retry or the 416 retry).
        if (retryRequested) {
          retryRequested = false
          continue
        }
        if (retriedFresh) {
          retriedFresh = false
          continue
        }
        return Outcome.Failed("Unexpected transfer state")
      } catch (error: Exception) {
        if (cancelRequests.remove(id)) return Outcome.Cancelled
        if (pauseRequests.remove(id)) return Outcome.Paused
        return Outcome.Failed(error.message ?: "Network error")
      } finally {
        activeCalls.remove(id)
      }
    }
  }

  // ---------------------------------------------------------- notifications --

  private fun ensureChannel(context: Context) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      if (manager.getNotificationChannel(CHANNEL_ID) == null) {
        manager.createNotificationChannel(
          NotificationChannel(CHANNEL_ID, "Downloads", NotificationManager.IMPORTANCE_LOW).apply {
            description = "Cinemax download progress and completion"
          },
        )
      }
    }
  }

  private fun buildProgressNotification(context: Context, title: String, downloaded: Long, total: Long): android.app.Notification {
    val builder = NotificationCompat.Builder(context, CHANNEL_ID)
      .setSmallIcon(android.R.drawable.stat_sys_download)
      .setContentTitle(title)
      .setOnlyAlertOnce(true)
      .setOngoing(true)
      .setPriority(NotificationCompat.PRIORITY_LOW)
    if (total > 0L) {
      val percent = ((downloaded * 100) / total).toInt().coerceIn(0, 100)
      builder.setContentText("Downloading · $percent%")
      builder.setProgress(100, percent, false)
    } else {
      builder.setContentText("Downloading…")
      builder.setProgress(0, 0, true)
    }
    return builder.build()
  }

  private fun postCompletionNotification(context: Context, id: Long, title: String) {
    val preferences = preferences(context)
    if (!preferences.getBoolean(DownloadMetadata.NOTIFICATIONS_ENABLED, true)) return
    if (!preferences.getBoolean(DownloadMetadata.notificationKey(id), true)) return
    if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) return
    ensureChannel(context)
    val completionUrl = preferences.getString(DownloadMetadata.completionUrlKey(id), null)
    val builder = NotificationCompat.Builder(context, CHANNEL_ID)
      .setSmallIcon(android.R.drawable.stat_sys_download_done)
      .setContentTitle("Download complete")
      .setContentText(title)
      .setAutoCancel(true)
      .setPriority(NotificationCompat.PRIORITY_DEFAULT)
    if (!completionUrl.isNullOrBlank()) {
      val intent = Intent(Intent.ACTION_VIEW, Uri.parse(completionUrl)).apply {
        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
      }
      val pending = PendingIntent.getActivity(
        context, (id % 100000).toInt(), intent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )
      builder.setContentIntent(pending)
    }
    NotificationManagerCompat.from(context).notify((id % 100000).toInt() + 2000, builder.build())
  }
}
