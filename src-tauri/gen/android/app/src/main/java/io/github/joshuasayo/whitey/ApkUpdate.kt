package io.github.joshuasayo.whitey

import java.io.File
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.net.URL
import java.security.MessageDigest

internal const val RELEASES = "https://github.com/JoshuaSayo/whitey/releases/"
internal const val APK_LIMIT = 128L * 1024 * 1024
private val apkName = Regex("""Whitey_([0-9]+\.[0-9]+\.[0-9]+)_android(-32bit)?\.apk""")

// GitHub redirects both the stable feed and versioned assets to its release CDN.
internal fun trustedDownload(url: URL): Boolean =
  url.protocol == "https" && url.userInfo == null && (url.port == -1 || url.port == 443) &&
    when (url.host) {
      "github.com" -> url.path.startsWith("/JoshuaSayo/whitey/releases/download/")
        || url.path == "/JoshuaSayo/whitey/releases/latest/download/latest.json"
      "release-assets.githubusercontent.com", "objects.githubusercontent.com", "github-releases.githubusercontent.com" -> true
      else -> false
    }

/** The checksum comes from the same stable tag, never from the WebView or the APK cache. */
internal class ApkUpdate(url: String, private val name: String) {
  val checksums: String
  private val cacheName: String

  init {
    val version = apkName.matchEntire(name)?.groupValues?.get(1) ?: throw IOException("not an update file")
    val base = RELEASES + "download/v$version/"
    if (url != base + name) throw IOException("wrong update address")
    checksums = base + "SHA256SUMS.txt"
    // WebView input identifies a release, never a file path. Each CPU type
    // has one native slot, checked against this release before every use.
    cacheName = if (name.endsWith("-32bit.apk")) "whitey-arm.apk" else "whitey-arm64.apk"
  }

  fun prepare(dir: File, sums: String, download: (File) -> Unit): File {
    val row = Regex("([a-f0-9]{64})  " + Regex.escape(name))
    val expected = sums.lineSequence().mapNotNull { row.matchEntire(it)?.groupValues?.get(1) }
      .singleOrNull() ?: throw IOException("couldn't verify the release checksum. Please try again later")
    val apk = File(dir, cacheName)
    if (matches(apk, expected)) return apk
    if (apk.exists() && !apk.delete()) throw IOException("couldn't replace the old download")
    val part = File(dir, "$cacheName.part")
    try {
      download(part)
      if (!matches(part, expected)) throw IOException("the download didn't match the release checksum. Please try again")
      if (!part.renameTo(apk)) throw IOException("couldn't save the download")
      return apk
    } finally {
      part.delete()
    }
  }

  private fun matches(file: File, expected: String): Boolean {
    if (!file.isFile || file.length() !in 1..APK_LIMIT) return false
    val digest = MessageDigest.getInstance("SHA-256")
    file.inputStream().buffered().use { input ->
      val buffer = ByteArray(64 * 1024)
      while (true) {
        val n = input.read(buffer)
        if (n < 0) break
        digest.update(buffer, 0, n)
      }
    }
    return digest.digest().joinToString("") { "%02x".format(it) } == expected
  }
}

/** Bound chunked responses too. Never write a byte past the declared or local limit. */
internal fun copyLimited(input: InputStream, out: OutputStream, length: Long, limit: Long, progress: (Long) -> Unit) {
  if (length > limit) throw IOException("the update is too large")
  val buffer = ByteArray(64 * 1024)
  var got = 0L
  while (true) {
    val n = input.read(buffer)
    if (n < 0) break
    got += n
    if (got > limit || (length >= 0 && got > length)) throw IOException("the update is too large")
    out.write(buffer, 0, n)
    progress(got)
  }
  if (got == 0L || (length >= 0 && got != length)) throw IOException("the download was cut off")
}
