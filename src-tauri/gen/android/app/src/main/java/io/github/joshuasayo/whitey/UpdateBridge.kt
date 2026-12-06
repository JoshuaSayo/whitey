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

  init {
    thread(name = "whitey-update-cleanup", isDaemon = true) { cleanUp() }
  }

  /** Start reading a small text file (the release feed). Returns a job id. */
  @JavascriptInterface
  fun fetchText(url: String): String = start { job ->
    val conn = open(url)
    try {
      job.text = conn.inputStream.bufferedReader().use { it.readText() }
    } finally {
      conn.disconnect()
    }
  }

  /** Start downloading an APK into the app's cache. Returns a job id. */
  @JavascriptInterface
  fun downloadApk(url: String, name: String): String = start { job ->
    if (!APK_NAME.matches(name)) throw IOException("not an update file")
    dir.mkdirs()
    val apk = File(dir, name)
    // Already downloaded (she went back to the installer, or allowed installs first).
    if (apk.isFile && apk.length() > 0) {
      job.total = apk.length()
      job.got = apk.length()
      return@start
    }
    val part = File(dir, "$name.part")
    val conn = open(url)
    try {
      job.total = conn.contentLengthLong
      conn.inputStream.use { input ->
        part.outputStream().use { out ->
          val buf = ByteArray(64 * 1024)
          while (true) {
            val n = input.read(buf)
            if (n < 0) break
            out.write(buf, 0, n)
            job.got += n
          }
        }
      }
    } finally {
      conn.disconnect()
    }
    if (job.total > 0 && part.length() != job.total) {
      part.delete()
      throw IOException("the download was cut off")
    }
    if (!part.renameTo(apk)) throw IOException("could not save the download")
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
  @JavascriptInterface
  fun installApk(name: String): String {
    if (!APK_NAME.matches(name)) return "error: not an update file"
    val apk = File(dir, name)
    if (!apk.isFile) return "error: the download is missing, please try again"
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

  private fun open(url: String): HttpURLConnection {
    if (!url.startsWith(RELEASES)) throw IOException("not Whitey's releases page")
    val conn = URL(url).openConnection() as HttpURLConnection
    conn.connectTimeout = 15_000
    conn.readTimeout = 30_000
    // GitHub sends release files from another https address.
    conn.instanceFollowRedirects = true
    conn.setRequestProperty("User-Agent", "Whitey-Android")
    val code = conn.responseCode
    if (code !in 200..299) {
      conn.disconnect()
      throw IOException("HTTP $code")
    }
    return conn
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

  companion object {
    private const val RELEASES = "https://github.com/JoshuaSayo/whitey/releases/"
    // Whitey_<version>_android.apk (64-bit phones) or Whitey_<version>_android-32bit.apk.
    private val APK_NAME = Regex("^Whitey_[0-9]+\\.[0-9]+\\.[0-9]+_android(-32bit)?\\.apk$")
  }
}
