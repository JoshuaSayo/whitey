package io.github.joshuasayo.whitey

import android.app.Activity
import android.graphics.Color
import android.os.Bundle
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

/**
 * Back on a bare board (src/app.ts). Finishing the activity would drop Undo and
 * start cold next time, so Whitey goes behind the other apps instead, like Home.
 */
class BackBridge(private val activity: Activity) {
  @JavascriptInterface
  fun leave() {
    activity.runOnUiThread { activity.moveTaskToBack(true) }
  }
}

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    // Dark status and navigation icons on Whitey's paper color.
    val paper = Color.parseColor("#F8F5EF")
    enableEdgeToEdge(
      statusBarStyle = SystemBarStyle.light(paper, paper),
      navigationBarStyle = SystemBarStyle.light(paper, paper),
    )
    super.onCreate(savedInstanceState)
    window.decorView.setBackgroundColor(paper)

    // Android draws apps edge to edge, under the status bar, the navigation bar, camera
    // cutouts and the keyboard. Pad the board by those insets so no button sits under a
    // system bar or a notch, and so the board shrinks above the keyboard while typing.
    val content = findViewById<View>(android.R.id.content)
    ViewCompat.setOnApplyWindowInsetsListener(content) { view, insets ->
      val safe = insets.getInsets(
        WindowInsetsCompat.Type.systemBars() or
          WindowInsetsCompat.Type.displayCutout() or
          WindowInsetsCompat.Type.ime(),
      )
      view.setPadding(safe.left, safe.top, safe.right, safe.bottom)
      WindowInsetsCompat.CONSUMED
    }
  }

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    // Only "Whitey Test" can be inspected over USB.
    if (BuildConfig.TEST_APP) WebView.setWebContentsDebuggingEnabled(true)
    // window.WhiteyAndroid: checks for a new version, downloads it and opens
    // Android's installer (UpdateBridge.kt, used by src/platform/android-update.ts).
    webView.addJavascriptInterface(UpdateBridge(this), "WhiteyAndroid")
    webView.addJavascriptInterface(ShareBridge(this), "WhiteyShare")
    webView.addJavascriptInterface(BackBridge(this), "WhiteyBack")
  }
}
