package com.cinemax.backgrounddownload

internal object DownloadMetadata {
  const val PREFERENCES = "cinemax-background-downloads"
  const val NOTIFICATIONS_ENABLED = "notifications-enabled"
  const val QUEUE_ITEMS = "queued-download-items"
  const val ACTIVE_QUEUE_DOWNLOAD_ID = "active-queue-download-id"

  fun recordIdKey(recordId: String): String = "native-id-$recordId"
  fun completionUrlKey(id: Long): String = "completion-url-$id"
  fun titleKey(id: Long): String = "title-$id"
  fun notificationKey(id: Long): String = "notification-enabled-$id"
}
