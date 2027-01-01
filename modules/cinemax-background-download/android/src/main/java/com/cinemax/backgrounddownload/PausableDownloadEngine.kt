package com.cinemax.backgrounddownload

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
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
 * exact byte the file already holds. Up to three transfers run in parallel.
 * When a signed CDN link expires mid-transfer (HTTP 403/410) the engine
 * re-resolves a fresh URL from the Cinemax server and continues — the
 * KeithFlix self-healing behaviour. All state is kept in SharedPreferences
 * plus the partial files themselves, so progress survives process death and
 * is reconciled when the app returns.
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
    .dispatcher(okhttp3.Dispatcher().apply { maxRequests = 64; maxRequestsPerHost = 32 })
    .connectTimeout(30, TimeUnit.SECONDS)
    .readTimeout(60, TimeUnit.SECONDS)
    .writeTimeout(30, TimeUnit.SECONDS)
    .build()

  @Volatile var workerAlive: Boolean = false
  @Volatile var preparingActive: Boolean = false

  /** JS quick-download preparing keepalive: foreground service stays up
   *  (process stays alive) while episodes resolve, even with empty queue. */
  fun setPreparing(context: Context, active: Boolean) {
    preparingActive = active
    if (active) DownloadService.start(context)
  }
  fun isOnline(context: Context): Boolean {
    return try {
      val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
      val caps = cm.getNetworkCapabilities(cm.activeNetwork) ?: return false
      caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    } catch (_: Exception) { true }
  }

  /** Data finished mid-download: wait (pause/cancel still honoured)
   *  instead of failing the episode permanently. Resumes by itself
   *  when internet returns. */
  fun waitForInternet(context: Context, id: Long): Boolean {
    while (!isOnline(context)) {
      if (cancelRequests.contains(id) || pauseRequests.contains(id)) return false
      try { Thread.sleep(5_000L) } catch (_: InterruptedException) { return false }
    }
    return true
  }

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
        if (existingStatus == STATUS_RUNNING || existingStatus == STATUS_PAUSED) {
          return existingId
        }
        if (existingStatus == STATUS_PENDING) {
          // A pending record whose queue entry was lost (worker exited in
          // the start/stop race) would otherwise sit forever: nothing ever
          // re-started the service for it. Re-queue it if missing and
          // always (re)start the service.
          synchronized(this) {
            val queue = readQueue(preferences)
            var present = false
            for (index in 0 until queue.length()) {
              if (queue.optJSONObject(index)?.optLong("id", -1L) == existingId) present = true
            }
            if (!present) {
              val url = preferences.getString(DownloadMetadata.urlKey(existingId), "") ?: ""
              val filename = preferences.getString(DownloadMetadata.filenameKey(existingId), "cinemax-download.bin") ?: "cinemax-download.bin"
              val title = preferences.getString(DownloadMetadata.titleKey(existingId), "Cinemax download") ?: "Cinemax download"
              queue.put(JSONObject().put("id", existingId).put("url", url).put("filename", filename).put("title", title).put("recordId", recordId))
              preferences.edit().putString(DownloadMetadata.QUEUE_ITEMS, queue.toString()).commit()
            }
          }
          DownloadService.start(context)
          return existingId
        }
      }
    }

    val url = options["url"]?.toString()?.trim().orEmpty()
    if (url.isEmpty()) return null
    val filename = options["filename"]?.toString()?.trim().orEmpty().ifEmpty { "cinemax-download.bin" }
    val title = options["title"]?.toString()?.trim().orEmpty().ifEmpty { "Cinemax download" }
    val completionUrl = options["completionUrl"]?.toString()?.trim().orEmpty()
    val refreshJson = options["refreshJson"]?.toString()?.trim().orEmpty()
    val kind = options["kind"]?.toString()?.trim().orEmpty()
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
      .putString(DownloadMetadata.kindKey(id), kind)
      .remove(DownloadMetadata.reasonKey(id))
    if (recordId.isNotEmpty()) edit.putLong(DownloadMetadata.recordIdKey(recordId), id)
    if (completionUrl.isNotEmpty()) edit.putString(DownloadMetadata.completionUrlKey(id), completionUrl)
    if (refreshJson.isNotEmpty()) edit.putString(DownloadMetadata.refreshKey(id), refreshJson)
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

  // ------------------------------------------------------------ active set --

  private fun activeIds(preferences: SharedPreferences): MutableList<Long> {
    val raw = preferences.getString(DownloadMetadata.ACTIVE_IDS, "") ?: ""
    val ids = mutableListOf<Long>()
    for (part in raw.split(",")) {
      val value = part.trim().toLongOrNull()
      if (value != null && value > 0L && !ids.contains(value)) ids.add(value)
    }
    return ids
  }

  @Synchronized
  private fun addActive(context: Context, id: Long) {
    val preferences = preferences(context)
    val ids = activeIds(preferences)
    if (!ids.contains(id)) {
      ids.add(id)
      preferences.edit().putString(DownloadMetadata.ACTIVE_IDS, ids.joinToString(",")).commit()
    }
  }

  @Synchronized
  private fun removeActive(context: Context, id: Long) {
    val preferences = preferences(context)
    val ids = activeIds(preferences)
    if (ids.remove(id)) {
      preferences.edit().putString(DownloadMetadata.ACTIVE_IDS, ids.joinToString(",")).commit()
    }
  }

  /** If the process died mid-transfer, the persisted status still says
   *  "running" but no worker exists — put those items back on the queue. */
  fun ensureRunning(context: Context) {
    val preferences = preferences(context)
    // Reconnect / app launch: revive downloads that failed only because
    // data ended (segment/playlist/network), preserving segment index.
    synchronized(this) {
      val queue = readQueue(preferences)
      val queuedIds = mutableSetOf<Long>()
      for (index in 0 until queue.length()) queue.optJSONObject(index)?.optLong("id", -1L)?.let { queuedIds.add(it) }
      var revived = false
      val edit = preferences.edit()
      for (key in preferences.all.keys.filter { it.startsWith("engine-status-") }) {
        val fid = key.removePrefix("engine-status-").toLongOrNull() ?: continue
        if (preferences.getString(DownloadMetadata.statusKey(fid), null) != STATUS_FAILED) continue
        val reason = (preferences.getString(DownloadMetadata.reasonKey(fid), "") ?: "").lowercase()
        val networkish = listOf("segment", "playlist", "network", "unable to resolve", "timeout", "connection", "no data").any { reason.contains(it) }
        if (!networkish || queuedIds.contains(fid)) continue
        val url = preferences.getString(DownloadMetadata.urlKey(fid), "") ?: ""
        if (url.isEmpty()) continue
        val filename = preferences.getString(DownloadMetadata.filenameKey(fid), "cinemax-download.bin") ?: "cinemax-download.bin"
        val title = preferences.getString(DownloadMetadata.titleKey(fid), "Cinemax download") ?: "Cinemax download"
        queue.put(JSONObject().put("id", fid).put("url", url).put("filename", filename).put("title", title).put("recordId", ""))
        edit.putString(DownloadMetadata.statusKey(fid), STATUS_PENDING).remove(DownloadMetadata.reasonKey(fid))
        revived = true
      }
      if (revived) {
        edit.putString(DownloadMetadata.QUEUE_ITEMS, queue.toString()).commit()
        DownloadService.start(context)
      }
    }
    if (workerAlive) return
    var needsService = readQueue(preferences).length() > 0 || preparingActive
    val stranded = activeIds(preferences).filter { preferences.getString(DownloadMetadata.statusKey(it), null) == STATUS_RUNNING }
    if (stranded.isNotEmpty()) {
      synchronized(this) {
        val queue = readQueue(preferences)
        val queuedIds = mutableSetOf<Long>()
        for (index in 0 until queue.length()) queue.optJSONObject(index)?.optLong("id", -1L)?.let { queuedIds.add(it) }
        val restored = JSONArray()
        val edit = preferences.edit()
        for (activeId in stranded) {
          if (!queuedIds.contains(activeId)) {
            val url = preferences.getString(DownloadMetadata.urlKey(activeId), "") ?: ""
            val filename = preferences.getString(DownloadMetadata.filenameKey(activeId), "cinemax-download.bin") ?: "cinemax-download.bin"
            val title = preferences.getString(DownloadMetadata.titleKey(activeId), "Cinemax download") ?: "Cinemax download"
            restored.put(JSONObject().put("id", activeId).put("url", url).put("filename", filename).put("title", title).put("recordId", ""))
          }
          edit.putString(DownloadMetadata.statusKey(activeId), STATUS_PENDING)
        }
        for (index in 0 until queue.length()) restored.put(queue.optJSONObject(index))
        edit.putString(DownloadMetadata.QUEUE_ITEMS, restored.toString())
        edit.putString(DownloadMetadata.ACTIVE_IDS, "")
        edit.remove(DownloadMetadata.ACTIVE_QUEUE_DOWNLOAD_ID)
        edit.commit()
      }
      needsService = true
    }
    // Orphaned pending downloads: status says pending but the queue entry
    // is gone and no worker is alive (exit race / process death). Re-queue
    // them in id order so auto-next resumes systematically on app launch,
    // not only when the Downloads tab is opened.
    if (!workerAlive) {
      synchronized(this) {
        val queue = readQueue(preferences)
        val queuedIds = mutableSetOf<Long>()
        for (index in 0 until queue.length()) queue.optJSONObject(index)?.optLong("id", -1L)?.let { queuedIds.add(it) }
        val orphans = preferences.all.keys
          .filter { it.startsWith("engine-status-") }
          .mapNotNull { it.removePrefix("engine-status-").toLongOrNull() }
          .filter { preferences.getString(DownloadMetadata.statusKey(it), null) == STATUS_PENDING && !queuedIds.contains(it) }
          .sorted()
        if (orphans.isNotEmpty()) {
          for (orphanId in orphans) {
            val url = preferences.getString(DownloadMetadata.urlKey(orphanId), "") ?: ""
            if (url.isEmpty()) continue
            val filename = preferences.getString(DownloadMetadata.filenameKey(orphanId), "cinemax-download.bin") ?: "cinemax-download.bin"
            val title = preferences.getString(DownloadMetadata.titleKey(orphanId), "Cinemax download") ?: "Cinemax download"
            queue.put(JSONObject().put("id", orphanId).put("url", url).put("filename", filename).put("title", title).put("recordId", ""))
          }
          preferences.edit().putString(DownloadMetadata.QUEUE_ITEMS, queue.toString()).commit()
          needsService = true
        }
      }
    }
    if (needsService) DownloadService.start(context)
  }

  /** True while queued work or JS preparing remains — the service thread
   *  re-runs the loop instead of stopping if work landed in the exit race. */
  fun hasPendingWork(context: Context): Boolean {
    val preferences = preferences(context)
    return preparingActive || readQueue(preferences).length() > 0 ||
      activeIds(preferences).any { preferences.getString(DownloadMetadata.statusKey(it), null) == STATUS_RUNNING }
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
      .remove(DownloadMetadata.refreshKey(id))
      .remove(DownloadMetadata.kindKey(id))
      .remove(DownloadMetadata.segIndexKey(id))
      .remove(DownloadMetadata.segCountKey(id))
      .remove(DownloadMetadata.notificationKey(id))
      .remove(DownloadMetadata.completionUrlKey(id))
    edit.commit()
    removeActive(context, id)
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

  // Sequential episode queue: one video/episode at a time (segments inside
  // it fetch 8-parallel for speed); when it finishes the next queued
  // episode auto-starts in queue order. Subtitles use separate workers.
  private const val MAX_WORKERS = 1

  private val progressById = ConcurrentHashMap<Long, Pair<String, Int>>()

  /** Runs the queue with up to MAX_WORKERS transfers in parallel (the
   *  KeithFlix model). Blocks until every worker drains the queue; called
   *  on the service's own thread. */
  fun runLoop(service: DownloadService) {
    val context: Context = service
    workerAlive = true
    ensureChannel(context)
    try {
      val workers = mutableListOf<Thread>()
      for (index in 0 until MAX_WORKERS) {
        val worker = Thread { runWorker(service, subtitleOnly = false) }
        workers.add(worker)
        worker.start()
      }
      // Subtitles run on their own workers so tiny subtitle files never
      // occupy an episode slot (previously 8 subtitles could block video).
      for (index in 0 until 2) {
        val worker = Thread { runWorker(service, subtitleOnly = true) }
        workers.add(worker)
        worker.start()
      }
      for (worker in workers) {
        try { worker.join() } catch (_: InterruptedException) { }
      }
    } finally {
      workerAlive = false
      progressById.clear()
      // Only stop the service when truly drained; if work landed in the
      // exit race the service thread re-runs this loop for it.
      if (!hasPendingWork(context)) {
        service.clearForeground()
        service.stopSelf()
      }
    }
  }

  private fun isSubtitleItem(preferences: SharedPreferences, item: JSONObject): Boolean {
    val id = item.optLong("id", -1L)
    if (preferences.getString(DownloadMetadata.kindKey(id), "") == "subtitle") return true
    // Legacy queued subtitles (pre-kind) are identifiable by record id/title.
    return item.optString("recordId", "").contains("-subtitle-") ||
      item.optString("title", "").endsWith(" subtitles")
  }

  private fun runWorker(service: DownloadService, subtitleOnly: Boolean) {
    val context: Context = service
    var idleSince = System.currentTimeMillis()
    while (true) {
      val preferences = preferences(context)
      val item: JSONObject? = synchronized(this) {
        val queue = readQueue(preferences)
        var picked: JSONObject? = null
        var pickedIndex = -1
        for (index in 0 until queue.length()) {
          val candidate = queue.optJSONObject(index) ?: continue
          if (isSubtitleItem(preferences, candidate) == subtitleOnly) { picked = candidate; pickedIndex = index; break }
        }
        if (picked == null) null else {
          queue.remove(pickedIndex)
          preferences.edit().putString(DownloadMetadata.QUEUE_ITEMS, queue.toString()).commit()
          picked
        }
      }
      if (item == null) {
        // Stay alive while JS is preparing episodes or new items may land;
        // exit only after a quiet period with nothing queued/preparing.
        val queueEmpty = readQueue(preferences).length() == 0
        if (queueEmpty && !preparingActive && System.currentTimeMillis() - idleSince > 8_000L) break
        try { Thread.sleep(500L) } catch (_: InterruptedException) { break }
        continue
      }
      idleSince = System.currentTimeMillis()
      val id = item.optLong("id", -1L)
      if (id <= 0L) continue
      val title = preferences.getString(DownloadMetadata.titleKey(id), null) ?: item.optString("title", "Cinemax download")
      addActive(context, id)
      preferences.edit().putString(DownloadMetadata.statusKey(id), STATUS_RUNNING).commit()
      progressById[id] = Pair(title, -1)
      updateForeground(service)
      val outcome = transfer(context, id, title) { downloaded, total ->
        val percent = if (total > 0L) ((downloaded * 100) / total).toInt().coerceIn(0, 99) else -1
        progressById[id] = Pair(title, percent)
        updateForeground(service)
      }
      progressById.remove(id)
      when (outcome) {
        is Outcome.Completed -> {
          preferences.edit().putString(DownloadMetadata.statusKey(id), STATUS_COMPLETED).commit()
          postCompletionNotification(context, id, title)
        }
        is Outcome.Paused -> {
          pauseRequests.remove(id)
          cancelRequests.remove(id)
          preferences.edit().putString(DownloadMetadata.statusKey(id), STATUS_PAUSED).commit()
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
            .commit()
        }
      }
      removeActive(context, id)
      updateForeground(service)
    }
  }

  private fun updateForeground(service: DownloadService) {
    val context: Context = service
    val entries = progressById.values.toList()
    if (entries.isEmpty()) {
      // Never leave a stale "Downloading 100%" foreground notification:
      // replace it with the preparing/idle state once transfers finish.
      val idle = NotificationCompat.Builder(context, CHANNEL_ID)
        .setSmallIcon(android.R.drawable.stat_sys_download)
        .setContentTitle("Cinemax downloads")
        .setContentText(if (preparingActive) "Preparing downloads…" else "Downloads up to date")
        .setOnlyAlertOnce(true).setOngoing(true)
        .setPriority(NotificationCompat.PRIORITY_LOW).build()
      service.showForeground(idle)
      return
    }
    val first = entries[0]
    val notification = if (entries.size == 1) {
      buildProgressNotification(context, first.first, if (first.second >= 0) first.second.toLong() else 0L, if (first.second >= 0) 100L else 0L)
    } else {
      val known = entries.map { it.second }.filter { it >= 0 }
      val average = if (known.isEmpty()) -1 else known.sum() / known.size
      val builder = NotificationCompat.Builder(context, CHANNEL_ID)
        .setSmallIcon(android.R.drawable.stat_sys_download)
        .setContentTitle("${entries.size} downloads in progress")
        .setContentText(first.first + if (entries.size > 2) " +${entries.size - 1} more" else " +1 more")
        .setOnlyAlertOnce(true)
        .setOngoing(true)
        .setPriority(NotificationCompat.PRIORITY_LOW)
      if (average >= 0) {
        builder.setProgress(100, average, false)
      } else {
        builder.setProgress(0, 0, true)
      }
      builder.build()
    }
    service.showForeground(notification)
  }

  private fun transfer(context: Context, id: Long, title: String, onProgress: (Long, Long) -> Unit): Outcome {
    val preferences = preferences(context)
    if (preferences.getString(DownloadMetadata.kindKey(id), "") == "hls") return transferHls(context, id, onProgress)
    if ((preferences.getString(DownloadMetadata.urlKey(id), "") ?: "").isEmpty()) return Outcome.Failed("Missing download URL")
    val file = fileFor(context, id) ?: return Outcome.Failed("Missing download filename")
    val headersJson = runCatching { JSONObject(preferences.getString(DownloadMetadata.headersKey(id), "{}")) }.getOrElse { JSONObject() }

    var retriedFresh = false
    var retryRequested = false
    var refreshRequested = false
    var refreshReason = "The download link expired and could not be refreshed"
    var refreshAttempts = 0
    var stalledRetries = 0
    var throttleRetries = 0
    var networkRetries = 0
    var lastProgressBytes = -1L
    while (true) {
      if (cancelRequests.remove(id)) return Outcome.Cancelled
      if (pauseRequests.remove(id)) return Outcome.Paused
      val url = preferences.getString(DownloadMetadata.urlKey(id), "") ?: ""
      if (url.isEmpty()) return Outcome.Failed("Missing download URL")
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
            response.code == 426 || response.code == 429 -> {
              // CDN throttling / signature rejection (426 seen on every
              // episode when the URL was signed for a server IP). Back off
              // and retry the same URL first; if it persists, refresh.
              throttleRetries += 1
              if (throttleRetries <= 3) {
                Thread.sleep(5_000L * throttleRetries)
                retryRequested = true
              } else {
                refreshReason = "The download server kept rejecting the link (HTTP ${response.code})"
                refreshRequested = true
              }
              return@use null
            }
            response.code == 403 || response.code == 410 -> {
              // Signed CDN links expire mid-download. Ask the Cinemax
              // server for a fresh link (KeithFlix-style self-healing)
              // instead of failing the whole download.
              refreshReason = "The download link expired and could not be refreshed"
              refreshRequested = true
              return@use null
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
            // If retries stop making progress, the link has probably died —
            // try one refresh, then give up honestly.
            if (cancelRequests.remove(id)) return Outcome.Cancelled
            if (pauseRequests.remove(id)) return Outcome.Paused
            if (file.length() == lastProgressBytes) {
              stalledRetries += 1
            } else {
              stalledRetries = 0
              lastProgressBytes = file.length()
            }
            if (stalledRetries >= 3) {
              refreshReason = "The connection kept dropping and the link could not be refreshed"
              refreshRequested = true
            } else {
              retryRequested = true
            }
            return@use null
          }
          onProgress(file.length(), file.length())
          return Outcome.Completed
        }
        // Reached via return@use paths (refresh, early-close retry or the
        // 416 retry).
        if (refreshRequested) {
          refreshRequested = false
          if (refreshAttempts < 2 && resolveFreshUrl(context, id)) {
            refreshAttempts += 1
            stalledRetries = 0
            lastProgressBytes = -1L
            continue
          }
          return Outcome.Failed(refreshReason)
        }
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
        // A dropped connection on paid/unstable data must not kill the
        // whole movie: keep the partial file and resume with Range after
        // a short backoff, several times, before failing honestly.
        if (!isOnline(context)) {
          if (!waitForInternet(context, id)) {
            return if (cancelRequests.contains(id)) Outcome.Cancelled else Outcome.Paused
          }
          continue
        }
        networkRetries += 1
        if (networkRetries <= 6) {
          try { Thread.sleep(minOf(30_000L, 2_000L * networkRetries)) } catch (_: InterruptedException) { }
          continue
        }
        return Outcome.Failed(error.message ?: "Network error")
      } finally {
        activeCalls.remove(id)
      }
    }
  }

  /** Asks the Cinemax server for a fresh playback URL for the same
   *  title/season/episode/quality and stores it as this download's URL.
   *  Returns true when a new URL was saved. */
  private fun resolveFreshUrl(context: Context, id: Long): Boolean {
    val preferences = preferences(context)
    val raw = preferences.getString(DownloadMetadata.refreshKey(id), null) ?: return false
    val info = runCatching { JSONObject(raw) }.getOrNull() ?: return false
    val apiBase = info.optString("apiBase", "").trimEnd('/')
    val subjectId = info.optString("subjectId", "")
    if (apiBase.isEmpty() || subjectId.isEmpty()) return false
    val quality = info.optString("quality", "")
    val input = JSONObject()
      .put("subjectId", subjectId)
      .put("detailPath", info.optString("detailPath", ""))
      .put("season", info.optInt("season", 0))
      .put("episode", info.optInt("episode", 0))
    val wrapper = JSONObject().put("json", input)
    val encoded = java.net.URLEncoder.encode(wrapper.toString(), "UTF-8")
    val request = Request.Builder().url("$apiBase/api/trpc/moviebox.playback?input=$encoded").build()
    var fresh = ""
    try {
      client.newCall(request).execute().use { response ->
        if (response.isSuccessful) {
          val bodyText = response.body?.string() ?: ""
          val streams = runCatching {
            JSONObject(bodyText).optJSONObject("result")?.optJSONObject("data")?.optJSONObject("json")?.optJSONArray("streams")
          }.getOrNull()
          if (streams != null) {
            var fallback = ""
            var index = 0
            while (index < streams.length()) {
              val stream = streams.optJSONObject(index)
              index += 1
              if (stream == null) continue
              val candidate = stream.optString("url", "")
              if (candidate.isEmpty()) continue
              if (!candidate.substringBefore("?").endsWith(".mp4")) continue
              if (fallback.isEmpty()) fallback = candidate
              if (quality.isNotEmpty() && stream.optString("label", "") == quality) {
                fresh = candidate
                break
              }
            }
            if (fresh.isEmpty()) fresh = fallback
          }
        }
      }
    } catch (error: Exception) {
      return false
    }
    if (fresh.isEmpty()) return false
    preferences.edit().putString(DownloadMetadata.urlKey(id), fresh).commit()
    return true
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

  private class SegmentExpiredException(val code: Int) : Exception("HTTP $code")

  /** HLS download: fetch playlist, segments fetched 8-parallel, append segments in order to one .ts file.
   *  Resume from persisted segment index; signed segment URLs expire ~30min,
   *  so on 403/410 re-fetch the playlist (same URL re-mints) and continue. */
  private fun transferHls(context: Context, id: Long, onProgress: (Long, Long) -> Unit): Outcome {
    val preferences = preferences(context)
    val playlistUrl = preferences.getString(DownloadMetadata.urlKey(id), "") ?: ""
    if (playlistUrl.isEmpty()) return Outcome.Failed("Missing download URL")
    val file = fileFor(context, id) ?: return Outcome.Failed("Missing download filename")
    val headersJson = runCatching { JSONObject(preferences.getString(DownloadMetadata.headersKey(id), "{}")) }.getOrElse { JSONObject() }
    fun request(url: String): Request {
      val b = Request.Builder().url(url)
      val keys = headersJson.keys()
      while (keys.hasNext()) { val k = keys.next(); b.header(k, headersJson.optString(k, "")) }
      return b.build()
    }
    var segments: List<String> = emptyList()
    var playlistFetchedAt = 0L
    fun fetchPlaylist(): Boolean {
      val call = client.newCall(request(playlistUrl)); activeCalls[id] = call
      return try {
        call.execute().use { resp ->
          if (!resp.isSuccessful) return false
          val text = resp.body?.string() ?: return false
          if (!text.startsWith("#EXTM3U")) return false
          val base = playlistUrl
          val urls = mutableListOf<String>()
          for (line in text.lineSequence()) {
            val t = line.trim()
            if (t.startsWith("#EXT-X-MAP:")) {
              val uri = Regex("URI=\"([^\"]+)\"").find(t)?.groupValues?.get(1)
              if (uri != null) urls.add(java.net.URI(base).resolve(uri).toString())
            } else if (t.isNotEmpty() && !t.startsWith("#")) {
              urls.add(java.net.URI(base).resolve(t).toString())
            }
          }
          if (urls.isEmpty()) return false
          segments = urls; playlistFetchedAt = System.currentTimeMillis()
          preferences.edit().putInt(DownloadMetadata.segCountKey(id), urls.size).commit()
          true
        }
      } catch (_: Exception) { false }
    }
    // Playlist fetch retries: one transient failure on slow data used to
    // fail the whole movie before a single segment landed.
    var playlistAttempts = 0
    while (!fetchPlaylist()) {
      if (!isOnline(context)) {
        if (!waitForInternet(context, id)) {
          return if (cancelRequests.contains(id)) Outcome.Cancelled else Outcome.Paused
        }
        continue
      }
      playlistAttempts += 1
      if (cancelRequests.contains(id)) return Outcome.Cancelled
      if (pauseRequests.contains(id)) return Outcome.Paused
      if (playlistAttempts >= 4) return Outcome.Failed("Could not load download playlist")
      try { Thread.sleep(2_000L * playlistAttempts) } catch (_: InterruptedException) { }
    }
    var index = preferences.getInt(DownloadMetadata.segIndexKey(id), 0)
    if (index > segments.size) index = 0
    if (index == 0 && file.exists()) file.delete()
    // Sliding-window segment fetching: up to 8 segments in flight, written
    // to the .ts file strictly in playlist order as each next segment
    // completes. The old batch-of-8 barrier made every batch wait for its
    // slowest segment before fetching more, and one failed segment
    // discarded the whole batch. Resume stays segment-index based: the
    // persisted index only advances after that segment is on disk.
    val segmentPool = java.util.concurrent.Executors.newFixedThreadPool(8)
    val output = FileOutputStream(file, true)
    try {
      val inFlight = ArrayDeque<Pair<Int, java.util.concurrent.Future<ByteArray>>>()
      var nextToFetch = index
      fun submitSegment(segmentIndex: Int): java.util.concurrent.Future<ByteArray> {
        val url = segments[segmentIndex]
        return segmentPool.submit<ByteArray> {
          var lastError: Exception? = null
          var attempt = 0
          while (attempt < 5) {
            attempt += 1
            try {
              client.newCall(request(url)).execute().use { resp ->
                if (resp.isSuccessful) {
                  val bytes = resp.body?.bytes() ?: ByteArray(0)
                  if (bytes.size < 100) throw java.io.IOException("tiny segment")
                  return@submit bytes
                }
                if (resp.code == 403 || resp.code == 410) throw SegmentExpiredException(resp.code)
                throw java.io.IOException("HTTP ${resp.code}")
              }
            } catch (e: SegmentExpiredException) {
              throw e
            } catch (e: Exception) {
              lastError = e
              // Offline must not consume the 5 retries and kill the
              // episode: wait for internet, then retry same segment.
              if (!isOnline(context)) {
                attempt -= 1 // offline wait does not consume a retry
                var waited = 0
                while (!isOnline(context) && waited < 720) {
                  Thread.sleep(5_000L); waited += 1
                }
              } else if (attempt < 5) Thread.sleep(minOf(15_000L, 1_500L * attempt))
            }
          }
          throw lastError ?: java.io.IOException("Segment download failed")
        }
      }
      var expiredRetries = 0
      while (index < segments.size) {
        if (cancelRequests.contains(id)) return Outcome.Cancelled
        if (pauseRequests.contains(id)) return Outcome.Paused
        while (inFlight.size < 8 && nextToFetch < segments.size) {
          inFlight.addLast(nextToFetch to submitSegment(nextToFetch))
          nextToFetch += 1
        }
        val (segmentIndex, future) = inFlight.removeFirst()
        val bytes: ByteArray = try {
          future.get()
        } catch (e: java.util.concurrent.ExecutionException) {
          if (cancelRequests.contains(id)) return Outcome.Cancelled
          if (pauseRequests.contains(id)) return Outcome.Paused
          val cause = e.cause
          if (cause is SegmentExpiredException) {
            // Signed segment URLs expired: re-mint the playlist and
            // refetch from this segment. In-flight segments hold stale
            // URLs too, so drop them; already-written segments stay.
            expiredRetries += 1
            if (expiredRetries > 4 || !fetchPlaylist()) return Outcome.Failed("Download link expired (HTTP ${cause.code})")
            inFlight.forEach { it.second.cancel(true) }
            inFlight.clear()
            nextToFetch = segmentIndex
            continue
          }
          return Outcome.Failed(cause?.message ?: "Segment download failed")
        }
        output.write(bytes)
        output.flush()
        index = segmentIndex + 1
        preferences.edit().putInt(DownloadMetadata.segIndexKey(id), index).commit()
        val totalEst = if (index > 0) file.length() * segments.size / index else 0L
        if (totalEst > 0) preferences.edit().putLong(DownloadMetadata.totalKey(id), totalEst).commit()
        onProgress(file.length(), totalEst)
        if (System.currentTimeMillis() - playlistFetchedAt > 25 * 60_000L && index < segments.size) {
          // Proactively re-mint before signed URLs die; in-flight fetches
          // keep their (still valid) URLs, new submits use fresh ones.
          fetchPlaylist()
        }
      }
    } finally {
      segmentPool.shutdownNow()
      output.flush(); output.close()
    }
    if (file.length() <= 0L) return Outcome.Failed("Download produced no data")
    preferences.edit().putLong(DownloadMetadata.totalKey(id), file.length()).commit()
    return Outcome.Completed
  }
}
