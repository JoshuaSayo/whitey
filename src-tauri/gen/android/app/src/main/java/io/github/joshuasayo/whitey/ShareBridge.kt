package io.github.joshuasayo.whitey

import android.app.Activity
import android.content.ClipData
import android.content.Intent
import android.util.Base64
import android.webkit.JavascriptInterface
import androidx.core.content.FileProvider
import java.io.File
import kotlin.concurrent.thread

/** A separate authority restricted to Whitey's private PNG cache. */
class ShareImageProvider : FileProvider()

/** The board supplies rendered pixels only. Neither a path nor a destination comes from JS. */
class ShareBridge(private val activity: Activity) {
  private val dir = File(activity.cacheDir, "shared-png")
  private var pending: File? = null
  @Volatile private var state = "idle"

  @JavascriptInterface
  fun chooserState(): String = state

  init {
    thread(name = "whitey-share-cleanup", isDaemon = true) { cleanUp() }
  }

  private fun cleanUp() {
    // A receiving app can read asynchronously, even after Whitey resumes.
    val cutoff = System.currentTimeMillis() - 24 * 60 * 60 * 1000L
    dir.listFiles()?.forEach { file ->
      if (file.lastModified() < cutoff && file.isFile) file.delete()
    }
  }

  /** Called serially on WebView's bridge thread. Each piece decodes to at most 32 KiB. */
  @JavascriptInterface
  fun appendPng(data: String, first: Boolean, last: Boolean): Boolean {
    if (state == "starting") return false
    return try {
      require(data.length in 1..43692)
      val bytes = Base64.decode(data, Base64.NO_WRAP)
      require(bytes.size in 1..32768)
      if (first) {
        require(bytes.size >= PNG.size && bytes.copyOf(PNG.size).contentEquals(PNG))
        pending?.delete()
        dir.mkdirs()
        cleanUp()
        pending = File.createTempFile("Whitey-", ".png", dir)
      }
      val png = checkNotNull(pending)
      require(png.length() + bytes.size <= 24 * 1024 * 1024)
      png.appendBytes(bytes)
      if (last) {
        val uri = FileProvider.getUriForFile(activity, "${activity.packageName}.shareimage", png)
        val send = Intent(Intent.ACTION_SEND).apply {
          type = "image/png"
          putExtra(Intent.EXTRA_STREAM, uri)
          clipData = ClipData.newUri(activity.contentResolver, "Whitey", uri)
          addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        state = "starting"
        activity.runOnUiThread {
          try {
            check(!activity.isFinishing && !activity.isDestroyed)
            activity.startActivity(Intent.createChooser(send, null))
            state = "opened"
          } catch (_: Exception) {
            state = "error"
            png.delete()
          }
        }
        pending = null
      }
      true
    } catch (_: Exception) {
      state = "error"
      pending?.delete()
      pending = null
      false
    }
  }

  private companion object {
    val PNG = byteArrayOf(0x89.toByte(), 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)
  }
}
