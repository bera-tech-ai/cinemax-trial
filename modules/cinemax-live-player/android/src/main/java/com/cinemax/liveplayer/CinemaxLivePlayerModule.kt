package com.cinemax.liveplayer

import android.content.Context
import android.net.Uri
import android.view.ViewGroup
import android.widget.FrameLayout
import androidx.annotation.Keep
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.drm.DefaultDrmSessionManager
import androidx.media3.exoplayer.drm.FrameworkMediaDrm
import androidx.media3.exoplayer.drm.LocalMediaDrmCallback
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

/**
 * Native live-sports player (Media3 ExoPlayer).
 *
 * expo-video cannot play DRM DASH, so live sports uses this view instead:
 * HLS and DASH both play here, with a standard DRM configuration built from
 * the provider-supplied channel fields (scheme / api), matching the working
 * provider app exactly:
 *  - DRM applies only when `api` is non-empty and the URL contains ".mpd".
 *  - scheme "1" -> Widevine; anything else -> ClearKey.
 *  - api is an http(s) licence URL -> licence flow against that server.
 *  - api is non-URL ClearKey material (ready JWK JSON, or hex
 *    "kid:key[:kid:key…]") -> LocalMediaDrmCallback serves exactly that
 *    provider-supplied key locally, dummy licence URI on the MediaItem.
 * No keys are extracted, derived or bypassed; only what the feed hands the
 * player is used. Movies and drama stay on expo-video.
 */
@UnstableApi
@Keep
class CinemaxLivePlayerView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  val onStatusChange by EventDispatcher<Map<String, Any?>>()

  // The PlayerView child must be measured/laid out by Android: React Native
  // only sizes this ExpoView, and without Android layout the child can stay
  // 0x0 (black picture) — the same opt-in expo-video's VideoView makes.
  override val shouldUseAndroidLayout: Boolean = true

  private val playerView = PlayerView(context).apply {
    useController = false
    layoutParams = LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
  }
  private var player: ExoPlayer? = null
  private var currentSourceKey: String = ""
  private var wantPlaying: Boolean = true
  private var volume: Float = 1f

  private data class Source(
    val url: String,
    val scheme: String,
    val api: String,
    val headers: Map<String, String>,
  )

  // Kept across detach: onDetachedFromWindow releases the player (rotation,
  // fullscreen reparenting), and reattach must restart the same source
  // instead of leaving a dead black view.
  private var storedSource: Source? = null

  init {
    addView(playerView, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
    super.onLayout(changed, left, top, right, bottom)
    if (width > 0 && height > 0) {
      // Belt and braces with shouldUseAndroidLayout: guarantee the
      // PlayerView child gets a real non-zero size.
      playerView.measure(
        MeasureSpec.makeMeasureSpec(width, MeasureSpec.EXACTLY),
        MeasureSpec.makeMeasureSpec(height, MeasureSpec.EXACTLY),
      )
      playerView.layout(0, 0, width, height)
    }
  }

  fun setSource(source: Map<String, Any?>?) {
    val url = source?.get("url")?.toString()?.trim().orEmpty()
    val scheme = source?.get("scheme")?.toString()?.trim().orEmpty()
    val api = source?.get("api")?.toString()?.trim().orEmpty()
    @Suppress("UNCHECKED_CAST")
    val headers = (source?.get("headers") as? Map<String, Any?>)
      ?.mapValues { it.value?.toString().orEmpty() }
      ?.filterValues { it.isNotEmpty() }
      ?: emptyMap()
    val key = listOf(url, scheme, api, headers.toString()).joinToString("|")
    if (url.isEmpty() || key == currentSourceKey) return
    currentSourceKey = key
    val parsed = Source(url, scheme, api, headers)
    storedSource = parsed
    start(parsed)
  }

  fun setPlaying(playing: Boolean) {
    val resuming = playing && !wantPlaying
    wantPlaying = playing
    val exoPlayer = player
    if (resuming && exoPlayer != null && exoPlayer.isCurrentMediaItemLive) {
      // Resume at the live edge: resuming where the viewer paused leaves
      // playback minutes behind live, and once those segments expire from
      // the playlist the picture freezes/buffers instead of playing.
      exoPlayer.seekToDefaultPosition()
    }
    exoPlayer?.playWhenReady = playing
  }

  fun setResizeMode(mode: String?) {
    playerView.resizeMode = when (mode) {
      "fill" -> AspectRatioFrameLayout.RESIZE_MODE_ZOOM
      "stretch" -> AspectRatioFrameLayout.RESIZE_MODE_FILL
      else -> AspectRatioFrameLayout.RESIZE_MODE_FIT
    }
  }

  fun setVolume(value: Float) {
    volume = value.coerceIn(0f, 1f)
    player?.volume = volume
  }

  fun destroy() {
    storedSource = null
    currentSourceKey = ""
    releasePlayer()
  }

  private fun drmUuid(scheme: String): UUID =
    if (scheme.trim() == "1") C.WIDEVINE_UUID else C.CLEARKEY_UUID

  private fun isLicenceUrl(api: String): Boolean =
    api.startsWith("http://") || api.startsWith("https://")

  /** DRM gate: provider api present AND a DASH (.mpd) stream URL. */
  private fun drmApplies(source: Source): Boolean =
    source.api.isNotEmpty() && source.url.lowercase().contains(".mpd")

  private fun drmConfiguration(source: Source): MediaItem.DrmConfiguration? {
    if (!drmApplies(source)) return null
    val licenceUri = if (isLicenceUrl(source.api)) source.api else DUMMY_LICENCE_URI
    return MediaItem.DrmConfiguration.Builder(drmUuid(source.scheme))
      .setLicenseUri(licenceUri)
      .setMultiSession(false)
      .build()
  }

  /**
   * ClearKey licence response (JWK) for provider-supplied material:
   * ready JSON passes through verbatim; otherwise hex kid:key pairs
   * (spaces around the colon tolerated) become JWK oct keys.
   * Returns null when the material cannot be parsed.
   */
  private fun clearKeyJson(api: String): ByteArray? {
    val value = api.trim()
    if (value.startsWith("{")) {
      return try {
        JSONObject(value)
        value.toByteArray(Charsets.UTF_8)
      } catch (_: Exception) {
        null
      }
    }
    // "kid://key" is the same pair with a scheme-like separator.
    val parts = value.replace("://", ":").split(":").map { it.trim() }
    if (parts.size < 2 || parts.size % 2 != 0) return null
    val hex = Regex("^[0-9a-fA-F]{32}$")
    if (parts.any { !hex.matches(it) }) return null
    fun hexToBase64Url(hexValue: String): String {
      val bytes = ByteArray(hexValue.length / 2) {
        hexValue.substring(it * 2, it * 2 + 2).toInt(16).toByte()
      }
      return android.util.Base64.encodeToString(
        bytes,
        android.util.Base64.URL_SAFE or android.util.Base64.NO_PADDING or android.util.Base64.NO_WRAP,
      )
    }
    val keys = JSONArray()
    for (index in parts.indices step 2) {
      keys.put(JSONObject().apply {
        put("kty", "oct")
        put("kid", hexToBase64Url(parts[index].lowercase()))
        put("k", hexToBase64Url(parts[index + 1].lowercase()))
      })
    }
    val response = JSONObject().apply {
      put("keys", keys)
      put("type", "temporary")
    }
    return response.toString().toByteArray(Charsets.UTF_8)
  }

  private fun start(source: Source) {
    releasePlayer()
    val userAgent = source.headers.entries
      .firstOrNull { it.key.equals("user-agent", ignoreCase = true) }?.value
      ?: DEFAULT_USER_AGENT
    val httpFactory = DefaultHttpDataSource.Factory()
      .setUserAgent(userAgent)
      // Manifests/segments regularly redirect https -> http (and back);
      // without this those channels die on the redirect.
      .setAllowCrossProtocolRedirects(true)
      .setDefaultRequestProperties(
        source.headers.filterKeys { !it.equals("user-agent", ignoreCase = true) },
      )
    val mediaSourceFactory = DefaultMediaSourceFactory(context)
      .setDataSourceFactory(DefaultDataSource.Factory(context, httpFactory))
    if (source.api.isNotEmpty() && !isLicenceUrl(source.api)) {
      // Provider-supplied ClearKey material served locally. Installed as
      // the session-manager provider (not just a MediaItem config) so the
      // local callback is what actually answers licence requests; the
      // MediaItem carries the dummy licence URI alongside it.
      clearKeyJson(source.api)?.let { licenceResponse ->
        val drmSessionManager = DefaultDrmSessionManager.Builder()
          .setUuidAndExoMediaDrmProvider(drmUuid(source.scheme), FrameworkMediaDrm.DEFAULT_PROVIDER)
          .setMultiSession(false)
          .build(LocalMediaDrmCallback(licenceResponse))
        mediaSourceFactory.setDrmSessionManagerProvider { drmSessionManager }
      }
    }
    val exoPlayer = ExoPlayer.Builder(context)
      .setMediaSourceFactory(mediaSourceFactory)
      .setRenderersFactory(
        DefaultRenderersFactory(context).setEnableDecoderFallback(true),
      )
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
        val detail = listOfNotNull(
          error.errorCodeName,
          error.message,
          error.cause?.message,
        ).filter { it.isNotBlank() }.distinct().joinToString(": ")
        onStatusChange(mapOf("status" to "error", "error" to detail))
      }
    })
    playerView.player = exoPlayer
    // No mime-type forcing: Media3 infers HLS vs DASH from the URL.
    val mediaItem = MediaItem.Builder()
      .setUri(Uri.parse(source.url))
      .apply { drmConfiguration(source)?.let { setDrmConfiguration(it) } }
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
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    val source = storedSource
    if (source != null && player == null) start(source)
  }

  companion object {
    private const val DUMMY_LICENCE_URI = "https://local.cricz/license"
    private const val DEFAULT_USER_AGENT =
      "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36"
  }
}

@UnstableApi
@Keep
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
      Prop("resizeMode") { view: CinemaxLivePlayerView, resizeMode: String? ->
        view.setResizeMode(resizeMode)
      }
      OnViewDestroys { view: CinemaxLivePlayerView ->
        view.destroy()
      }
    }
  }
}
