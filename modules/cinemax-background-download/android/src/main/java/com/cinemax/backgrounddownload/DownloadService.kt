package com.cinemax.backgrounddownload

import android.app.Notification
import android.app.Service
import android.content.Context
import android.content.Intent
import android.os.IBinder

/**
 * Foreground service that hosts the pausable download engine while transfers
 * are active, so Android does not kill the process mid-download when the user
 * leaves the app. The service stops itself when the queue drains.
 */
class DownloadService : Service() {
  @Volatile private var running = false

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    // Android requires startForeground() promptly after
    // startForegroundService(); promote immediately, the engine replaces
    // this with per-download progress as transfers run.
    try {
      val notification = androidx.core.app.NotificationCompat.Builder(this, "cinemax-downloads")
        .setSmallIcon(android.R.drawable.stat_sys_download)
        .setContentTitle("Cinemax downloads")
        .setContentText("Preparing downloads…")
        .setOnlyAlertOnce(true)
        .setOngoing(true)
        .setPriority(androidx.core.app.NotificationCompat.PRIORITY_LOW)
        .build()
      startForeground(FOREGROUND_NOTIFICATION_ID, notification)
    } catch (_: Exception) {
    }
    // After a sticky restart (process killed while downloading), put
    // stranded "running" items back on the queue before starting workers.
    try { PausableDownloadEngine.ensureRunning(this) } catch (_: Exception) { }
    if (!running) {
      running = true
      Thread {
        try {
          // Re-run while work remains: an enqueue that landed while the
          // previous loop was exiting saw `running == true`, so no new
          // loop was started for it and the download sat pending until
          // the user opened the Downloads tab. That race is why downloads
          // appeared to only start on the download page and why the next
          // episode sometimes never auto-started.
          do {
            PausableDownloadEngine.runLoop(this)
          } while (PausableDownloadEngine.hasPendingWork(this))
        } catch (_: Exception) {
          // State is persisted per download; ensureRunning() reconciles on
          // the next app interaction if the loop ever dies unexpectedly.
          PausableDownloadEngine.workerAlive = false
          clearForeground()
          stopSelf()
        } finally {
          running = false
        }
      }.start()
    }
    return START_STICKY
  }

  fun showForeground(notification: Notification) {
    try {
      startForeground(FOREGROUND_NOTIFICATION_ID, notification)
    } catch (_: Exception) {
      // Foreground promotion can fail if the service was started at a moment
      // Android forbids it; the transfer continues regardless and the next
      // progress update retries promotion.
    }
  }

  fun clearForeground() {
    try {
      @Suppress("DEPRECATION")
      stopForeground(true)
    } catch (_: Exception) {
    }
  }

  companion object {
    private const val FOREGROUND_NOTIFICATION_ID = 7801

    fun start(context: Context) {
      val intent = Intent(context, DownloadService::class.java)
      try {
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
          context.startForegroundService(intent)
        } else {
          context.startService(intent)
        }
      } catch (_: Exception) {
        // If Android refuses a foreground-service start (background limits),
        // the download stays queued and ensureRunning() retries when the app
        // next comes to the foreground.
      }
    }
  }
}
