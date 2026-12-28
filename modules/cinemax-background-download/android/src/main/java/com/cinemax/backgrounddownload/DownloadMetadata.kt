package com.cinemax.backgrounddownload

internal object DownloadMetadata {
  const val PREFERENCES = "cinemax-background-downloads"
  const val NOTIFICATIONS_ENABLED = "notifications-enabled"
  const val QUEUE_ITEMS = "queued-download-items"
  const val ACTIVE_QUEUE_DOWNLOAD_ID = "active-queue-download-id"
  const val ACTIVE_IDS = "active-download-ids"

  // Pausable engine state (per download id).
  const val NEXT_ID = "engine-next-id"
  fun statusKey(id: Long): String = "engine-status-$id"
  fun urlKey(id: Long): String = "engine-url-$id"
  fun filenameKey(id: Long): String = "engine-filename-$id"
  fun totalKey(id: Long): String = "engine-total-$id"
  fun reasonKey(id: Long): String = "engine-reason-$id"
  fun headersKey(id: Long): String = "engine-headers-$id"
  fun refreshKey(id: Long): String = "engine-refresh-$id"
  fun kindKey(id: Long): String = "engine-kind-$id"
  fun segIndexKey(id: Long): String = "engine-seg-index-$id"
  fun segCountKey(id: Long): String = "engine-seg-count-$id"

  fun recordIdKey(recordId: String): String = "native-id-$recordId"
  fun completionUrlKey(id: Long): String = "completion-url-$id"
  fun titleKey(id: Long): String = "title-$id"
  fun notificationKey(id: Long): String = "notification-enabled-$id"
}
