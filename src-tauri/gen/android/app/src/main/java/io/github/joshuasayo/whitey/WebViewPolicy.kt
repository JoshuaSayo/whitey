package io.github.joshuasayo.whitey

internal fun allowWebViewInspection(testBuild: Boolean, packageName: String): Boolean =
  testBuild && packageName == "io.github.joshuasayo.whitey.test"

// Android parses the normalized URL again before handing it to another app.
internal fun isWebLink(scheme: String?, host: String?): Boolean =
  (scheme == "https" || scheme == "http") && !host.isNullOrBlank()
