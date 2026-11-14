package com.cinemax.backgrounddownload

internal object DownloadMetadata {
  const val PREFERENCES = "cinemax-background-downloads"
  const val NOTIFICATIONS_ENABLED = "notifications-enabled"

  fun recordIdKey(recordId: String): String = "native-id-$recordId"
  fun completionUrlKey(id: Long): String = "completion-url-$id"
  fun titleKey(id: Long): String = "title-$id"
}
