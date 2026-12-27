package io.github.joshuasayo.whitey

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.webkit.JavascriptInterface
import androidx.core.content.FileProvider
import androidx.core.content.pm.PackageInfoCompat
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger
import kotlin.concurrent.thread

/**
 * The native half of in-app updates on Android (src/platform/android-update.ts),
 * available to the board as `window.WhiteyAndroid`.
 *
 * It only reads from Whitey's own releases page, only installs APKs it downloaded
 * itself, and leaves the install to Android's installer: she always confirms there,
 * and Android only accepts an APK signed with the same key as the installed app, so
 * it arrives as an update that keeps her board.
 *
 * Calls from JavaScript never block the board: network work runs on its own thread
 * as a "job" that the board polls.
 */
class UpdateBridge(private val activity: Activity) {
  private class Job {
    @Volatile var state = "running"
    @Volatile var got = 0L
    @Volatile var total = -1L
    @Volatile var text: String? = null
    @Volatile var error: String? = null
  }

  private val jobs = ConcurrentHashMap<String, Job>()
  private val nextId = AtomicInteger()
  private val dir: File
    get() = File(activity.cacheDir, "updates")

  private val updateLock = Any()

  init {
    thread(name = "whitey-update-cleanup", isDaemon = true) { synchronized(updateLock) { cleanUp() } }
  }

  @JavascriptInterface
  fun fetchText(url: String): String = start { job ->
    if (url != RELEASES + "latest/download/latest.json") throw IOException("not the update feed")
    job.text = readText(url, 256L * 1024)
  }

  private fun readText(url: String, limit: Long): String {
    val out = ByteArrayOutputStream()
    transfer(url) { conn ->
      conn.inputStream.use { copyLimited(it, out, conn.contentLengthLong, limit) {} }
    }
    return out.toString("UTF-8")
  }

  /** One background job from checksum lookup through installer handoff.
   * There is no JavaScript method to install a cache file by itself. */
  @JavascriptInterface
  fun startUpdate(url: String, name: String): String = start { job ->
    val update = ApkUpdate(url, name)
    synchronized(updateLock) {
      val sums = readText(update.checksums, 16L * 1024)
      dir.mkdirs()
      val apk = update.prepare(dir, sums) { part ->
        transfer(url) { conn ->
          job.total = conn.contentLengthLong
          conn.inputStream.use { input ->
            part.outputStream().use { out ->
              copyLimited(input, out, job.total, APK_LIMIT) { job.got = it }
            }
          }
        }
      }
      job.total = apk.length()
      job.got = job.total
      job.text = installApk(apk)
    }
  }

  /**
   * The CPU types this phone runs, best first (for example "arm64-v8a,armeabi-v7a,armeabi").
   * Each release has a 64-bit and a 32-bit APK; the board picks the one that fits.
   */
  @JavascriptInterface
  fun abis(): String = Build.SUPPORTED_ABIS.joinToString(",")

  /** A job as JSON. A finished job is forgotten once it has been read. */
  @JavascriptInterface
  fun job(id: String): String {
    val job = jobs[id] ?: return JSONObject().put("state", "error").put("error", "unknown job").toString()
    val state = job.state
    val o = JSONObject().put("state", state).put("got", job.got).put("total", job.total)
    job.text?.let { o.put("text", it) }
    job.error?.let { o.put("error", it) }
    if (state != "running") jobs.remove(id)
    return o.toString()
  }

  /**
   * Hand a downloaded APK to Android's installer. Returns "installer", or "permission"
   * after opening the "Install unknown apps" switch for Whitey, or "error: <reason>".
   */
  private fun installApk(apk: File): String {
    val pm = activity.packageManager
    // Check it really is a newer Whitey before showing it to her.
    val info = pm.getPackageArchiveInfo(apk.path, 0)
    if (info == null) {
      apk.delete()
      return "error: the download was damaged, please try again"
    }
    if (info.packageName != activity.packageName) {
      apk.delete()
      return "error: the downloaded file isn't Whitey"
    }
    val installed = PackageInfoCompat.getLongVersionCode(pm.getPackageInfo(activity.packageName, 0))
    if (PackageInfoCompat.getLongVersionCode(info) <= installed) {
      apk.delete()
      return "error: you already have this version"
    }
    // Android 8 and later ask once whether Whitey may install apps.
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !pm.canRequestPackageInstalls()) {
      try {
        activity.startActivity(
          Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${activity.packageName}")),
        )
        return "permission"
      } catch (e: Exception) {
        // No such settings screen on this phone: the installer asks for it itself.
      }
    }
    return try {
      val uri = FileProvider.getUriForFile(activity, "${activity.packageName}.fileprovider", apk)
      activity.startActivity(
        Intent(Intent.ACTION_VIEW)
          .setDataAndType(uri, "application/vnd.android.package-archive")
          .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION),
      )
      "installer"
    } catch (e: Exception) {
      "error: ${e.message ?: "Android's installer did not open"}"
    }
  }

  private fun start(work: (Job) -> Unit): String {
    val id = nextId.incrementAndGet().toString()
    val job = Job()
    jobs[id] = job
    thread(name = "whitey-update-$id", isDaemon = true) {
      try {
        work(job)
        job.state = "done"
      } catch (e: Exception) {
        job.error = e.message ?: e.javaClass.simpleName
        job.state = "error"
      }
    }
    return id
  }

  private fun transfer(url: String, read: (HttpURLConnection) -> Unit) {
    var target = URL(url)
    repeat(5) {
      if (!trustedDownload(target)) throw IOException("unexpected release address")
      val conn = target.openConnection() as HttpURLConnection
      try {
        conn.connectTimeout = 15_000
        conn.readTimeout = 30_000
        conn.instanceFollowRedirects = false
        conn.setRequestProperty("User-Agent", "Whitey-Android")
        conn.setRequestProperty("Accept-Encoding", "identity")
        when (val code = conn.responseCode) {
          200 -> return read(conn)
          301, 302, 303, 307, 308 -> {
            val location = conn.getHeaderField("Location") ?: throw IOException("missing release address")
            target = URL(target, location)
          }
          else -> throw IOException("HTTP $code")
        }
      } finally {
        conn.disconnect()
      }
    }
    throw IOException("too many release redirects")
  }

  /** Remove unfinished downloads and APKs of versions that are already installed. */
  private fun cleanUp() {
    try {
      val pm = activity.packageManager
      val installed = PackageInfoCompat.getLongVersionCode(pm.getPackageInfo(activity.packageName, 0))
      dir.listFiles()?.forEach { f ->
        val stale = when {
          f.name.endsWith(".part") -> true
          f.name.endsWith(".apk") ->
            (pm.getPackageArchiveInfo(f.path, 0)?.let { PackageInfoCompat.getLongVersionCode(it) } ?: -1L) <= installed
          else -> false
        }
        if (stale) f.delete()
      }
    } catch (e: Exception) {
      // Only tidying up; never matters for the board.
    }
  }
}
