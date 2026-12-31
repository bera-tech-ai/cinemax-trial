package com.cinemax.backgrounddownload

import android.content.Context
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
      PausableDownloadEngine.ensureRunning(context)
      val id = context.getSharedPreferences(DownloadMetadata.PREFERENCES, Context.MODE_PRIVATE)
        .getLong(DownloadMetadata.recordIdKey(recordId), -1L)
      if (id > 0L) id.toDouble() else null
    }

    AsyncFunction("clearDownloadRecordMapping") { recordId: String ->
      PausableDownloadEngine.removeQueuedRecord(context, recordId)
      Unit
    }

    AsyncFunction("startDownload") { options: Map<String, Any?> ->
      val url = options["url"]?.toString()?.trim().orEmpty()
      require(url.isNotEmpty()) { "A download URL is required" }
      val downloadId = PausableDownloadEngine.enqueue(context, options)
      mapOf("id" to downloadId?.toDouble())
    }

    AsyncFunction("getStatus") { id: Double ->
      PausableDownloadEngine.status(context, id.toLong())
    }

    AsyncFunction("pauseDownload") { id: Double ->
      PausableDownloadEngine.pause(context, id.toLong())
      Unit
    }

    AsyncFunction("resumeDownload") { id: Double ->
      PausableDownloadEngine.resume(context, id.toLong())
      Unit
    }

    AsyncFunction("cancelDownload") { id: Double ->
      PausableDownloadEngine.cancel(context, id.toLong())
      Unit
    }

    AsyncFunction("ensureDownloads") {
      PausableDownloadEngine.ensureRunning(context)
      Unit
    }

    AsyncFunction("setPreparingDownloads") { active: Boolean ->
      PausableDownloadEngine.setPreparing(context, active)
      Unit
    }
  }
}
