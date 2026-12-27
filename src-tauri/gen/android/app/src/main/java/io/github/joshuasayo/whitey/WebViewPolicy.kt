package io.github.joshuasayo.whitey

internal fun allowWebViewInspection(testBuild: Boolean, packageName: String): Boolean =
  testBuild && packageName == "io.github.joshuasayo.whitey.test"
