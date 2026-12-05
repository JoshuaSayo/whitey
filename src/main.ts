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
  document.body.insertAdjacentHTML(
    "beforeend",
    `<div style="position:fixed;inset:auto 12px 12px 12px;padding:12px;background:#fde8eb;border-radius:12px;font-family:system-ui">Whitey failed to start: ${String(err)}</div>`,
  );
});
