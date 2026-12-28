package io.github.joshuasayo.whitey

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.provider.OpenableColumns
import androidx.activity.result.ActivityResult
import app.tauri.annotation.ActivityCallback
import app.tauri.annotation.Command
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger

/** System handlers for picked boards and web links. A web link never gets a board URI grant. */
@TauriPlugin
class BoardFilesPlugin(private val host: Activity) : Plugin(host) {
  @Command
  fun openWebLink(invoke: Invoke) {
    val uri = Uri.parse(invoke.getArgs().optString("url"))
    if (!isWebLink(uri.scheme, uri.host)) {
      invoke.reject("Only http and https links can be opened")
      return
    }
    try {
      val intent = Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      host.applicationContext.startActivity(intent)
      invoke.resolve(JSObject())
    } catch (e: Exception) {
      invoke.reject(e.message ?: "No app could open this link")
    }
  }

  @Command
  fun pick(invoke: Invoke) {
    val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
      addCategory(Intent.CATEGORY_OPENABLE)
      type = "*/*" // .whitey has no registered MIME type
      addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
    }
    try {
      startActivityForResult(invoke, intent, "picked")
    } catch (e: Exception) {
      invoke.reject(e.message ?: "No document picker available")
    }
  }

  @ActivityCallback
  fun picked(invoke: Invoke, result: ActivityResult) {
    val response = JSObject()
    val uri = result.data?.data
    if (result.resultCode == Activity.RESULT_OK && uri != null && uri.scheme == "content") {
      response.put("path", uri.toString())
    }
    invoke.resolve(response)
  }

  private val writing = ConcurrentHashMap<Int, ParcelFileDescriptor>()
  private val lastWrite = AtomicInteger()

  // Google Drive keeps a file only once its own descriptor is closed. Handing that
  // descriptor over (detachFd) reads as a failure there and leaves an empty file, so
  // Rust writes through a duplicate and closeWrite closes the original.
  @Command
  fun openWrite(invoke: Invoke) {
    val uri = Uri.parse(invoke.getArgs().optString("path"))
    kotlin.concurrent.thread(name = "Whitey save") {
      try {
        val file = host.contentResolver.openFileDescriptor(uri, "wt") ?: throw Exception("This place can't be written to")
        val id = lastWrite.incrementAndGet()
        writing[id] = file
        val result = JSObject()
        result.put("id", id)
        result.put("fd", file.dup().detachFd())
        invoke.resolve(result)
      } catch (e: Exception) {
        invoke.reject(e.message ?: "This place can't be written to")
      }
    }
  }

  @Command
  fun closeWrite(invoke: Invoke) {
    val args = invoke.getArgs()
    val file = writing.remove(args.optInt("id"))
    kotlin.concurrent.thread(name = "Whitey save") {
      try {
        if (args.optBoolean("ok")) file?.close() else file?.closeWithError("Whitey could not finish the file")
        invoke.resolve(JSObject())
      } catch (e: Exception) {
        invoke.reject(e.message ?: "The file could not be finished")
      }
    }
  }

  // The document ID can be opaque and unrelated to the name typed in the picker.
  @Command
  fun displayName(invoke: Invoke) {
    val uri = Uri.parse(invoke.getArgs().optString("display"))
    kotlin.concurrent.thread(name = "Whitey picker name") {
      val result = JSObject()
      try {
        if (uri.scheme == "content") {
          host.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { row ->
            if (row.moveToFirst() && !row.isNull(0)) result.put("name", row.getString(0))
          }
        }
      } catch (_: Exception) {
        // A revoked grant or a provider without metadata must not fail the save.
      }
      invoke.resolve(result)
    }
  }

  // Only manage grants acquired by this feature. A provider can decline to
  // persist a URI. Whitey still has its local board and can ask again.
  @Command
  fun syncRecent(invoke: Invoke) {
    val args = invoke.getArgs()
    val paths = args.optJSONArray("paths")
    val keep = mutableSetOf<String>()
    if (paths != null) for (i in 0 until minOf(paths.length(), 8)) {
      val path = paths.optString(i)
      if (path.startsWith("content://")) keep.add(path)
    }
    val prefs = host.getSharedPreferences("whitey-board-files", Activity.MODE_PRIVATE)
    val owned = prefs.getStringSet("readable", emptySet()).orEmpty().toMutableSet()
    val resolver = host.contentResolver
    val read = Intent.FLAG_GRANT_READ_URI_PERMISSION
    for (path in owned.toList()) if (path !in keep) {
      try { resolver.releasePersistableUriPermission(Uri.parse(path), read) }
      catch (_: SecurityException) { /* already revoked */ }
      owned.remove(path)
    }
    val latest = args.optString("picked")
    if (latest in keep) {
      try {
        val uri = Uri.parse(latest)
        if (!resolver.persistedUriPermissions.any { it.uri == uri && it.isReadPermission }) {
          resolver.takePersistableUriPermission(uri, read)
          owned.add(latest)
        }
      } catch (_: SecurityException) { /* temporary access only */ }
    }
    prefs.edit().putStringSet("readable", owned).apply()
    invoke.resolve(JSObject())
  }
}
