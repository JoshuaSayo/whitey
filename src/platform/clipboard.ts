import { invoke } from "@tauri-apps/api/core";

/** Some WebKitGTK versions omit the PNG from the paste event. Leave any
 * populated event to the normal handler, including copied Whitey items. */
export function omittedClipboardPng(event: ClipboardEvent): Promise<File | null> | undefined {
  if (import.meta.env.TAURI_ENV_PLATFORM !== "linux" || event.type !== "paste" || !event.isTrusted) return;
  const data = event.clipboardData;
  if (!data || data.types.length || data.items.length || data.files.length) return;
  return invoke<ArrayBuffer>("read_pasted_png").then(bytes =>
    bytes.byteLength ? new File([bytes], "clipboard.png", { type: "image/png" }) : null,
  );
}

/** Clipboard access can be unavailable in a mobile webview. The caller
 * keeps the outline selected for a manual Copy in that case. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

interface ShareBridge {
  /** Each piece is separately encoded. Only the final piece opens Android's chooser. */
  appendPng(data: string, first: boolean, last: boolean): boolean;
  chooserState(): string;
}

type ImageTarget = (makePng: () => Promise<Uint8Array>) => Promise<void>;

/** Save PNG remains available even on a WebView without clipboard or sharing support. */
export function imageTarget(mobile: boolean): ImageTarget | null {
  if (mobile) {
    const bridge = (window as Window & { WhiteyShare?: ShareBridge }).WhiteyShare;
    if (typeof bridge?.appendPng !== "function" || typeof bridge.chooserState !== "function") return null;
    return async makePng => {
      const bytes = await makePng();
      if (!bytes.length || bytes.length > 24 * 1024 * 1024) throw Error("Try a smaller image.");
      // Keep both sides of the WebView bridge from holding a second, base64-sized PNG.
      const chunk = 32 * 1024;
      for (let at = 0; at < bytes.length; at += chunk) {
        const data = btoa(String.fromCharCode(...bytes.subarray(at, at + chunk)));
        if (!bridge.appendPng(data, at === 0, at + chunk >= bytes.length)) {
          throw Error("Android could not open the share sheet.");
        }
      }
      // Android starts the chooser on its UI thread. Give that thread time to run
      // without blocking WebView's synchronous bridge or assuming a recipient.
      for (let poll = 0; poll < 100; poll++) {
        const state = bridge.chooserState();
        if (state === "opened") return;
        if (state !== "starting") break;
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      throw Error("Android could not open the share sheet.");
    };
  }
  if (!navigator.clipboard?.write || typeof ClipboardItem !== "function" || ClipboardItem.supports?.("image/png") === false) return null;
  return async makePng => {
    // Request the write during the click. Drawing or decoding a picture can outlast user activation.
    const image = makePng().then(bytes => new Blob([bytes as BlobPart], { type: "image/png" }));
    await Promise.all([image, navigator.clipboard.write([new ClipboardItem({ "image/png": image })])]);
  };
}
