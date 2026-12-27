package io.github.joshuasayo.whitey

import java.io.ByteArrayOutputStream
import java.io.IOException
import java.net.URL
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class ApkUpdateTest {
  @get:Rule val tmp = TemporaryFolder()
  private val name = "Whitey_1.2.3_android.apk"
  private val base = "https://github.com/JoshuaSayo/whitey/releases/download/v1.2.3/"
  private val apk = ApkUpdate(base + name, name)
  // Standard SHA-256 test vector for the three bytes "abc".
  private val sum = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
  private val sums = "$sum  Whitey_1.2.3_android-32bit.apk\r\n$sum  $name\r\n"

  @Test fun onlyFollowsGitHubReleaseRedirectsOverHttps() {
    assertTrue(trustedDownload(URL(base + name)))
    assertTrue(trustedDownload(URL("https://release-assets.githubusercontent.com/release-file")))
    assertFalse(trustedDownload(URL("https://example.com/release-file")))
    assertFalse(trustedDownload(URL("http://release-assets.githubusercontent.com/release-file")))
    assertFalse(trustedDownload(URL("https://github.com/other/project/releases/download/file")))
  }

  @Test fun bindsTheChecksumToTheExactReleaseAndArchitecture() {
    assertEquals(base + "SHA256SUMS.txt", apk.checksums)
    assertThrows(IOException::class.java) { ApkUpdate(base + name, name.replace(".apk", "-32bit.apk")) }
    assertThrows(IOException::class.java) { ApkUpdate(base.replace("v1.", "v2.") + name, name) }
    for (bad in listOf("", sums.lines().first(), sums + sums, "$sum  other/$name", "bad  $name")) {
      assertThrows(IOException::class.java) { apk.prepare(tmp.root, bad) { fail("unexpected download") } }
    }
  }

  @Test fun usesOnlyNativeCacheSlotsAndRechecksThemAcrossVersions() {
    val arm = name.replace(".apk", "-32bit.apk")
    val arm64 = apk.prepare(tmp.root, sums) { it.writeText("abc") }
    val arm32 = ApkUpdate(base + arm, arm).prepare(tmp.root, sums) { it.writeText("abc") }
    assertEquals(tmp.root.resolve("whitey-arm64.apk"), arm64)
    assertEquals(tmp.root.resolve("whitey-arm.apk"), arm32)
    val next = name.replace("1.2.3", "1.2.4")
    val update = ApkUpdate(base.replace("1.2.3", "1.2.4") + next, next)
    val newer = "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824  $next"
    assertEquals(arm64, update.prepare(tmp.root, newer) { it.writeText("hello") })
    assertEquals("hello", arm64.readText())
    assertEquals("abc", arm32.readText())
  }

  @Test fun verifiesTheCacheOnEveryAttemptAndReplacesDamagedCopies() {
    val ready = apk.prepare(tmp.root, sums) { it.writeText("abc") }
    assertEquals(ready, apk.prepare(tmp.root, sums) { fail("valid cache should work") })
    ready.writeText("abd")
    assertEquals("abc", apk.prepare(tmp.root, sums) { it.writeText("abc") }.readText())
    assertEquals(listOf(ready.name), tmp.root.list()!!.toList())
  }

  @Test fun failedVerificationOrInterruptionNeverLeavesAnInstaller() {
    assertThrows(IOException::class.java) { apk.prepare(tmp.root, sums) { it.writeText("ab") } }
    assertThrows(IOException::class.java) {
      apk.prepare(tmp.root, sums) { it.writeText("a"); throw IOException("offline") }
    }
    assertTrue(tmp.root.list()!!.isEmpty())
  }

  @Test fun capsBothKnownAndUnknownLengthsAndRejectsTruncation() {
    for ((length, body) in listOf(4L to "abc", -1L to "abcd", 3L to "ab", 2L to "abc", 0L to "")) {
      val out = ByteArrayOutputStream()
      assertThrows(IOException::class.java) { copyLimited(body.byteInputStream(), out, length, 3) {} }
      assertTrue(out.size() <= 3)
    }
    for (length in listOf(-1L, 3L)) {
      var bytes = 0L
      val out = ByteArrayOutputStream()
      copyLimited("abc".byteInputStream(), out, length, 3) { bytes = it }
      assertEquals("abc", out.toString("UTF-8"))
      assertEquals(3L, bytes)
    }
  }
}
