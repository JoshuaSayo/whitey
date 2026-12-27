import { WhiteyApp } from "./app";
import { BrowserPlatform } from "./platform/browser";
import type { Platform } from "./platform/platform";
import { isTauri, TauriPlatform } from "./platform/tauri";

async function boot() {
  const platform: Platform = isTauri() ? new TauriPlatform() : new BrowserPlatform();
  const app = new WhiteyApp(platform);
  // Exposed for automated UI tests and debugging from the dev tools console.
  (window as any).whitey = app;
  await app.start();
}

boot().catch((err) => {
  console.error(err);
  const notice = document.createElement("div");
  notice.setAttribute("role", "alert");
  notice.className = "startup-error";
  notice.textContent = "Whitey failed to start: " + String(err);
  document.body.append(notice);
});
