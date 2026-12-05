package io.github.joshuasayo.whitey

import android.app.Activity
import android.util.Log
import app.tauri.annotation.Command
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSArray
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.common.model.DownloadConditions
import com.google.mlkit.common.model.RemoteModelManager
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognition
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognitionModel
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognitionModelIdentifier
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognizer
import com.google.mlkit.vision.digitalink.recognition.DigitalInkRecognizerOptions
import com.google.mlkit.vision.digitalink.recognition.Ink
import com.google.mlkit.vision.digitalink.recognition.RecognitionContext
import com.google.mlkit.vision.digitalink.recognition.WritingArea
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import org.json.JSONArray

/**
 * Find in handwriting on Android: Google ML Kit Digital Ink Recognition, called by the
 * Rust ink_* commands (src-tauri/src/ink.rs). The English and Filipino models (about
 * 20 MB each) are downloaded once, only after she taps Download in Find; after that,
 * handwriting is read on the phone with no internet.
 */
@TauriPlugin
class InkPlugin(activity: Activity) : Plugin(activity) {
  /** One background thread: ML Kit calls block, and the recognizer cache is not thread-safe. */
  private val worker = Executors.newSingleThreadExecutor()
  private val manager by lazy { RemoteModelManager.getInstance() }
  private val recognizers = HashMap<String, DigitalInkRecognizer>()

  /** English first (its guesses come first), then Filipino for Tagalog words, if ML Kit has it. */
  private val languages: List<Pair<String, DigitalInkRecognitionModel>> by lazy {
    listOfNotNull(model("en-US"), model("fil", "fil-PH", "tl"))
  }

  private fun model(vararg tags: String): Pair<String, DigitalInkRecognitionModel>? {
    for (tag in tags) {
      val id = try {
        DigitalInkRecognitionModelIdentifier.fromLanguageTag(tag)
      } catch (e: Exception) {
        null
      }
      if (id != null) return tag to DigitalInkRecognitionModel.builder(id).build()
    }
    return null
  }

  private fun downloaded(model: DigitalInkRecognitionModel): Boolean =
    Tasks.await(manager.isModelDownloaded(model), 30, TimeUnit.SECONDS) == true

  private fun recognizer(tag: String, model: DigitalInkRecognitionModel): DigitalInkRecognizer =
    recognizers.getOrPut(tag) {
      DigitalInkRecognition.getClient(DigitalInkRecognizerOptions.builder(model).build())
    }

  private fun background(invoke: Invoke, work: () -> Unit) {
    worker.execute {
      try {
        work()
      } catch (e: Exception) {
        Log.w(TAG, "handwriting", e)
        invoke.reject(e.message ?: e.javaClass.simpleName)
      }
    }
  }

  /** Ready when the English model is on the phone; otherwise Find offers the download. */
  @Command
  fun status(invoke: Invoke) {
    background(invoke) {
      val res = JSObject()
      val langs = languages
      if (langs.isEmpty()) {
        res.put("available", false)
        res.put("reason", "unsupported")
      } else {
        val ready = downloaded(langs[0].second)
        res.put("available", ready)
        if (!ready) {
          res.put("needsDownload", true)
          res.put("downloadSize", "${langs.size * 20} MB")
        }
        res.put("languages", JSArray(langs.map { it.first }))
      }
      invoke.resolve(res)
    }
  }

  /** She agreed in Find: download the models. English is needed; Filipino is a bonus. */
  @Command
  fun download(invoke: Invoke) {
    background(invoke) {
      val conditions = DownloadConditions.Builder().build()
      languages.forEachIndexed { i, (tag, model) ->
        try {
          if (!downloaded(model)) Tasks.await(manager.download(model, conditions), 10, TimeUnit.MINUTES)
        } catch (e: Exception) {
          if (i == 0) throw e
          Log.w(TAG, "optional handwriting model $tag not downloaded", e)
        }
      }
      invoke.resolve()
    }
  }

  /** {"groups": [line: [stroke: [x0, y0, x1, y1, ...]]]} -> {"results": [line: [guess, ...]]} */
  @Command
  fun recognize(invoke: Invoke) {
    val args = invoke.getArgs()
    background(invoke) {
      val groups = args.getJSONArray("groups")
      val ready = languages.filter { downloaded(it.second) }
      if (ready.isEmpty()) throw IllegalStateException("handwriting model not downloaded")
      val results = JSArray()
      for (g in 0 until groups.length()) {
        results.put(JSArray(readLine(groups.getJSONArray(g), ready)))
      }
      val res = JSObject()
      res.put("results", results)
      invoke.resolve(res)
    }
  }

  private fun readLine(strokes: JSONArray, langs: List<Pair<String, DigitalInkRecognitionModel>>): List<String> {
    val ink = Ink.builder()
    var minX = Float.MAX_VALUE
    var minY = Float.MAX_VALUE
    var maxX = -Float.MAX_VALUE
    var maxY = -Float.MAX_VALUE
    var t = 0L
    var any = false
    for (s in 0 until strokes.length()) {
      val flat = strokes.getJSONArray(s)
      if (flat.length() < 2) continue
      val stroke = Ink.Stroke.builder()
      var i = 0
      while (i + 1 < flat.length()) {
        val x = flat.getDouble(i).toFloat()
        val y = flat.getDouble(i + 1).toFloat()
        stroke.addPoint(Ink.Point.create(x, y, t))
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
        t += 8
        i += 2
      }
      ink.addStroke(stroke.build())
      any = true
      t += 120
    }
    if (!any) return emptyList()
    val built = ink.build()
    val context = RecognitionContext.builder()
      .setPreContext("")
      .setWritingArea(WritingArea(maxOf(1f, maxX - minX + 20f), maxOf(1f, maxY - minY + 20f)))
      .build()
    val perLanguage = langs.map { (tag, model) ->
      try {
        val result = Tasks.await(recognizer(tag, model).recognize(built, context), 30, TimeUnit.SECONDS)
        result.candidates.map { it.text }
      } catch (e: Exception) {
        Log.w(TAG, "handwriting line not read ($tag)", e)
        emptyList()
      }
    }
    // Best English guess, best Filipino guess, second English guess, and so on.
    val out = LinkedHashSet<String>()
    val depth = perLanguage.maxOfOrNull { it.size } ?: 0
    for (rank in 0 until depth) {
      for (guesses in perLanguage) {
        val g = guesses.getOrNull(rank)?.trim()
        if (!g.isNullOrEmpty()) out.add(g)
      }
    }
    return out.take(MAX_GUESSES)
  }

  companion object {
    private const val TAG = "WhiteyInk"
    private const val MAX_GUESSES = 12
  }
}
