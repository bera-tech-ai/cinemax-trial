package com.cinemax.backgrounddownload

import android.Manifest
import android.app.DownloadManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.database.Cursor
import android.net.Uri
import android.os.Build

class DownloadCompleteReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != DownloadManager.ACTION_DOWNLOAD_COMPLETE) return
    val id = intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1L)
    if (id < 0L) return

    val preferences = context.getSharedPreferences(DownloadMetadata.PREFERENCES, Context.MODE_PRIVATE)
    val completionUrl = preferences.getString(DownloadMetadata.completionUrlKey(id), null)
    val title = preferences.getString(DownloadMetadata.titleKey(id), "Cinemax download") ?: "Cinemax download"
    val manager = context.getSystemService(Context.DOWNLOAD_SERVICE) as? DownloadManager
    val status = runCatching {
      manager?.let { downloadStatus(it.query(DownloadManager.Query().setFilterById(id))) }
    }.getOrNull()
    if (status != null && status != DownloadManager.STATUS_SUCCESSFUL && status != DownloadManager.STATUS_FAILED) return
    val completed = status == DownloadManager.STATUS_SUCCESSFUL
    val shouldNotify = completed && !completionUrl.isNullOrBlank() &&
      preferences.getBoolean(DownloadMetadata.NOTIFICATIONS_ENABLED, true) &&
      preferences.getBoolean(DownloadMetadata.notificationKey(id), true) &&
      hasNotificationPermission(context)

    if (shouldNotify) {
      runCatching { postCompletionNotification(context, id, title, completionUrl!!) }
    }

    val wasActive = preferences.getLong(DownloadMetadata.ACTIVE_QUEUE_DOWNLOAD_ID, -1L) == id
    val edit = preferences.edit()
      .remove(DownloadMetadata.completionUrlKey(id))
      .remove(DownloadMetadata.titleKey(id))
      .remove(DownloadMetadata.notificationKey(id))
    if (wasActive) edit.remove(DownloadMetadata.ACTIVE_QUEUE_DOWNLOAD_ID)
    edit.commit()

    // Subtitle queue items intentionally have no completion URL, but still advance the queue.
    // The system broadcast is terminal even if the DownloadManager row was already removed;
    // in that case, release a matching queue slot without claiming the transfer succeeded.
    if (wasActive) DownloadQueue.startNext(context)
  }

  private fun postCompletionNotification(context: Context, id: Long, title: String, completionUrl: String) {
    val notifications = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      notifications.createNotificationChannel(
        NotificationChannel(CHANNEL_ID, "Downloads", NotificationManager.IMPORTANCE_DEFAULT).apply {
          description = "Cinemax offline download status"
        },
      )
    }

    val openDownloads = Intent(Intent.ACTION_VIEW, Uri.parse(completionUrl)).apply {
      setPackage(context.packageName)
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    }
    val pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT or
      (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE else 0)
    val pendingIntent = PendingIntent.getActivity(context, id.toInt(), openDownloads, pendingFlags)
    val notificationBuilder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(context, CHANNEL_ID)
    } else {
      Notification.Builder(context)
    }

    val notification = notificationBuilder
      .setSmallIcon(android.R.drawable.stat_sys_download_done)
      .setContentTitle("Download complete")
      .setContentText("$title is ready offline. Tap to open Cinemax Downloads.")
      .setContentIntent(pendingIntent)
      .setAutoCancel(true)
      .build()
    notifications.notify(id.toInt(), notification)
  }

  private fun downloadStatus(cursor: Cursor?): Int? {
    if (cursor == null) return null
    return cursor.use {
      if (!it.moveToFirst()) return@use null
      val statusIndex = it.getColumnIndex(DownloadManager.COLUMN_STATUS)
      if (statusIndex < 0) null else it.getInt(statusIndex)
    }
  }

  private fun hasNotificationPermission(context: Context): Boolean {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
      context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
    ) return false
    val notifications = context.getSystemService(NotificationManager::class.java) ?: return false
    return notifications.areNotificationsEnabled()
  }

  private companion object {
    const val CHANNEL_ID = "cinemax-downloads"
  }
}
