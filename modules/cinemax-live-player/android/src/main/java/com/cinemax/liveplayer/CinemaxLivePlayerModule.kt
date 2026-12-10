package com.cinemax.liveplayer

import android.content.Context
import android.net.Uri
import android.view.ViewGroup
import android.widget.FrameLayout
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.okhttp.OkHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.drm.DefaultDrmSessionManager
import androidx.media3.exoplayer.drm.FrameworkMediaDrm
import androidx.media3.exoplayer.drm.LocalMediaDrmCallback
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.ui.PlayerView
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import okhttp3.OkHttpClient
import org.json.JSONArray
import org.json.JSONObject

/**
 * Native live-sports player (Media3 ExoPlayer).
 *
 * expo-video cannot play DRM DASH, so live sports uses this view instead:
 * HLS and DASH both play here, with a standard DRM configuration built from
 * the provider-supplied channel fields (scheme / api / tokenApi):
 *  - api/tokenApi is an http(s) licence URL -> Widevine (or PlayReady /
 *    ClearKey when the scheme names it) licence flow against that server.
 *  - api is a provider-supplied ClearKey "kid:key" hex pair -> ClearKey
 *    local callback with exactly that key. No keys are extracted, derived
 *    or bypassed; only what the feed hands the player is used.
 * Movies and drama stay on expo-video.
 */
@UnstableApi
class CinemaxLivePlayerView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  val onStatusChange by EventDispatcher<Map<String, Any?>>()

  private val playerView = PlayerView(context).apply {
    useController = false
    layoutParams = LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
  }
  private var player: ExoPlayer? = null
  private var currentSourceKey: String = ""
  private var wantPlaying: Boolean = true
  private var volume: Float = 1f

  init {
    addView(playerView, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
  }

  fun setSource(source: Map<String, Any?>?) {
    val url = source?.get("url")?.toString()?.trim().orEmpty()
    val scheme = source?.get("scheme")?.toString()?.trim().orEmpty()
    val api = source?.get("api")?.toString()?.trim().orEmpty()
    val tokenApi = source?.get("tokenApi")?.toString()?.trim().orEmpty()
    @Suppress("UNCHECKED_CAST")
    val headers = (source?.get("headers") as? Map<String, Any?>)
      ?.mapValues { it.value?.toString().orEmpty() }
      ?.filterValues { it.isNotEmpty() }
      ?: emptyMap()
    val key = listOf(url, scheme, api, tokenApi, headers.toString()).joinToString("|")
    if (url.isEmpty() || key == currentSourceKey) return
    currentSourceKey = key
    start(url, scheme, api, tokenApi, headers)
  }

  fun setPlaying(playing: Boolean) {
    wantPlaying = playing
    player?.playWhenReady = playing
  }

  fun setVolume(value: Float) {
    volume = value.coerceIn(0f, 1f)
    player?.volume = volume
  }

  private fun drmConfiguration(scheme: String, api: String, tokenApi: String): MediaItem.DrmConfiguration? {
    val licenceUrl = listOf(api, tokenApi).firstOrNull { it.startsWith("http://") || it.startsWith("https://") }
    val clearKeyPair = parseClearKeyPair(api) ?: parseClearKeyPair(tokenApi)
    val schemeName = scheme.lowercase()
    return when {
      licenceUrl != null -> {
        val uuid = when {
          schemeName.contains("playready") -> C.PLAYREADY_UUID
          schemeName.contains("clear") -> C.CLEARKEY_UUID
          else -> C.WIDEVINE_UUID
        }
        MediaItem.DrmConfiguration.Builder(uuid)
          .setLicenseUri(licenceUrl)
          .setMultiSession(true)
          .build()
      }
      clearKeyPair != null -> MediaItem.DrmConfiguration.Builder(C.CLEARKEY_UUID)
        .setMultiSession(true)
        .build()
      else -> null
    }
  }

  /** Provider ClearKey fields arrive as "kidHex:keyHex" (or with "://"). */
  private fun parseClearKeyPair(value: String): Pair<String, String>? {
    val match = Regex("^([0-9a-fA-F]{32})(?:://|:)([0-9a-fA-F]{32})$").find(value.trim()) ?: return null
    return match.groupValues[1].lowercase() to match.groupValues[2].lowercase()
  }

  private fun clearKeyCallback(pair: Pair<String, String>): LocalMediaDrmCallback {
    // Standard ClearKey licence response (JWK) for the provider-supplied key.
    fun hexToBase64Url(hex: String): String {
      val bytes = ByteArray(hex.length / 2) { hex.substring(it * 2, it * 2 + 2).toInt(16).toByte() }
      return android.util.Base64.encodeToString(bytes, android.util.Base64.URL_SAFE or android.util.Base64.NO_PADDING or android.util.Base64.NO_WRAP)
    }
    val response = JSONObject().apply {
      put("keys", JSONArray().put(JSONObject().apply {
        put("kty", "oct")
        put("kid", hexToBase64Url(pair.first))
        put("k", hexToBase64Url(pair.second))
      }))
      put("type", "temporary")
    }
    return LocalMediaDrmCallback(response.toString().toByteArray(Charsets.UTF_8))
  }

  private fun start(url: String, scheme: String, api: String, tokenApi: String, headers: Map<String, String>) {
    releasePlayer()
    val httpFactory = OkHttpDataSource.Factory(OkHttpClient())
      .setUserAgent(headers["User-Agent"] ?: headers["user-agent"] ?: "Movie Room Android")
      .setDefaultRequestProperties(headers.filterKeys { !it.equals("user-agent", ignoreCase = true) })
    val mediaSourceFactory = DefaultMediaSourceFactory(context)
      .setDataSourceFactory(httpFactory)
    val clearKeyPair = parseClearKeyPair(api) ?: parseClearKeyPair(tokenApi)
    val licenceUrl = listOf(api, tokenApi).firstOrNull { it.startsWith("http") }
    if (clearKeyPair != null && licenceUrl == null) {
      // ClearKey with the provider-supplied key via the local callback;
      // Widevine/PlayReady licence URLs go through MediaItem.DrmConfiguration.
      val drmSessionManager = DefaultDrmSessionManager.Builder()
        .setUuidAndExoMediaDrmProvider(C.CLEARKEY_UUID, FrameworkMediaDrm.DEFAULT_PROVIDER)
        .setMultiSession(true)
        .build(clearKeyCallback(clearKeyPair))
      mediaSourceFactory.setDrmSessionManagerProvider { drmSessionManager }
    }
    val exoPlayer = ExoPlayer.Builder(context)
      .setMediaSourceFactory(mediaSourceFactory)
      .build()
    player = exoPlayer
    exoPlayer.volume = volume
    exoPlayer.addListener(object : Player.Listener {
      override fun onPlaybackStateChanged(state: Int) {
        when (state) {
          Player.STATE_READY -> onStatusChange(mapOf("status" to "readyToPlay"))
          Player.STATE_BUFFERING -> onStatusChange(mapOf("status" to "buffering"))
          Player.STATE_ENDED -> onStatusChange(mapOf("status" to "ended"))
          else -> Unit
        }
      }

      override fun onIsPlayingChanged(isPlaying: Boolean) {
        onStatusChange(mapOf("status" to if (isPlaying) "playing" else "paused"))
      }

      override fun onPlayerError(error: PlaybackException) {
        onStatusChange(mapOf("status" to "error", "error" to (error.message ?: error.errorCodeName)))
      }
    })
    playerView.player = exoPlayer
    val mediaItem = MediaItem.Builder()
      .setUri(Uri.parse(url))
      .apply { drmConfiguration(scheme, api, tokenApi)?.let { setDrmConfiguration(it) } }
      .build()
    exoPlayer.setMediaItem(mediaItem)
    exoPlayer.playWhenReady = wantPlaying
    exoPlayer.prepare()
  }

  private fun releasePlayer() {
    playerView.player = null
    player?.release()
    player = null
  }

  override fun onDetachedFromWindow() {
    super.onDetachedFromWindow()
    releasePlayer()
    currentSourceKey = ""
  }
}

@UnstableApi
class CinemaxLivePlayerModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("CinemaxLivePlayer")

    View(CinemaxLivePlayerView::class) {
      Events("onStatusChange")
      Prop("source") { view: CinemaxLivePlayerView, source: Map<String, Any?>? ->
        view.setSource(source)
      }
      Prop("playing") { view: CinemaxLivePlayerView, playing: Boolean? ->
        view.setPlaying(playing ?: true)
      }
      Prop("volume") { view: CinemaxLivePlayerView, volume: Double? ->
        view.setVolume((volume ?: 1.0).toFloat())
      }
      OnViewDestroys { view: CinemaxLivePlayerView ->
        view.setPlaying(false)
      }
    }
  }
}
