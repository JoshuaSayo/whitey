package io.github.joshuasayo.whitey

import android.app.Activity
import android.app.UiModeManager
import android.content.res.Configuration
import android.content.res.Resources
import android.graphics.Color
import android.os.Build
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

/**
 * Light or dark (src/ui/theme.ts). The choice is kept here too, for the first moment of the
 * next start. Android 12 and later also use it for the picture shown while Whitey opens.
 */
class ThemeBridge(private val activity: MainActivity) {
  @JavascriptInterface
  fun set(mode: String) {
    activity.runOnUiThread { activity.chooseTheme(mode) }
  }

  @JavascriptInterface
  fun deviceDark(): Boolean = activity.deviceDark()
}

class MainActivity : TauriActivity() {
  private val choices by lazy { getSharedPreferences("theme", MODE_PRIVATE) }
  private var webView: WebView? = null

  // The app's own setting changes what the activity sees, so this asks for the device's.
  fun deviceDark(): Boolean =
    Resources.getSystem().configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES

  fun chooseTheme(mode: String) {
    choices.edit().putString("mode", mode).apply()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      getSystemService(UiModeManager::class.java).setApplicationNightMode(
        when (mode) {
          "dark" -> UiModeManager.MODE_NIGHT_YES
          "device" -> UiModeManager.MODE_NIGHT_AUTO
          else -> UiModeManager.MODE_NIGHT_NO
        },
      )
    }
    paintBars()
  }

  /** The status and navigation bars, and what shows behind the board while it loads. */
  private fun paintBars() {
    val mode = choices.getString("mode", "light")
    val dark = mode == "dark" || (mode == "device" && deviceDark())
    // --paper in src/ui/styles.css.
    val paper = Color.parseColor(if (dark) "#1B1920" else "#F8F5EF")
    val style = if (dark) SystemBarStyle.dark(paper) else SystemBarStyle.light(paper, paper)
    enableEdgeToEdge(statusBarStyle = style, navigationBarStyle = style)
    window.decorView.setBackgroundColor(paper)
  }

  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    paintBars()
    webView?.evaluateJavascript("window.dispatchEvent(new Event('whitey-device-theme'))", null)
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    paintBars()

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
    // Set this explicitly for the whole process. A build flag alone is insufficient.
    WebView.setWebContentsDebuggingEnabled(allowWebViewInspection(BuildConfig.TEST_APP, packageName))
    // window.WhiteyAndroid: checks for a new version, downloads it and opens
    // Android's installer (UpdateBridge.kt, used by src/platform/android-update.ts).
    webView.addJavascriptInterface(UpdateBridge(this), "WhiteyAndroid")
    webView.addJavascriptInterface(ShareBridge(this), "WhiteyShare")
    webView.addJavascriptInterface(BackBridge(this), "WhiteyBack")
    webView.addJavascriptInterface(ThemeBridge(this), "WhiteyTheme")
    this.webView = webView
  }
}
