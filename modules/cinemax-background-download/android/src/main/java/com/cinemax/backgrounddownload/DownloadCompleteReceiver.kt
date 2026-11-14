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
    if (completionUrl.isNullOrBlank()) return

    val notificationsEnabled = preferences.getBoolean(DownloadMetadata.NOTIFICATIONS_ENABLED, true)
    val title = preferences.getString(DownloadMetadata.titleKey(id), "Cinemax download") ?: "Cinemax download"
    val manager = context.getSystemService(Context.DOWNLOAD_SERVICE) as? DownloadManager ?: return
    val cursor = manager.query(DownloadManager.Query().setFilterById(id))
    val completed = isSuccessful(cursor)
    preferences.edit()
      .remove(DownloadMetadata.completionUrlKey(id))
      .remove(DownloadMetadata.titleKey(id))
      .apply()
    if (!completed || !notificationsEnabled || !hasNotificationPermission(context)) return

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
    runCatching { notifications.notify(id.toInt(), notification) }
  }

  private fun isSuccessful(cursor: Cursor?): Boolean {
    if (cursor == null) return false
    return cursor.use {
      if (!it.moveToFirst()) return@use false
      val statusIndex = it.getColumnIndex(DownloadManager.COLUMN_STATUS)
      statusIndex >= 0 && it.getInt(statusIndex) == DownloadManager.STATUS_SUCCESSFUL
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
