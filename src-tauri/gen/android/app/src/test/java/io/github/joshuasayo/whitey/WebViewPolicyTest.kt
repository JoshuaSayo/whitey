package io.github.joshuasayo.whitey

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class WebViewPolicyTest {
  @Test fun onlyTheSeparateTestAppMayBeInspected() {
    val production = "io.github.joshuasayo.whitey"
    assertFalse(allowWebViewInspection(false, production))
    assertFalse(allowWebViewInspection(true, production))
    assertFalse(allowWebViewInspection(false, "$production.test"))
    assertFalse(allowWebViewInspection(true, "other.test"))
    assertTrue(allowWebViewInspection(true, "$production.test"))
  }
}
