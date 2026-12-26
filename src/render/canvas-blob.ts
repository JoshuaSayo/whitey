/**
 * canvas.toBlob, without the wait. Chromium encodes when the page is idle, and an Android
 * WebView that has nothing to draw never says it is: each picture then takes 4 seconds.
 * Asking for frames until it is done brings that down to a few milliseconds. A hidden page
 * gets no frames and may be closed any moment, so there it is encoded on the spot.
 */
export function canvasBlob(canvas: HTMLCanvasElement, mime: string, quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    let busy = true;
    const done = (blob: Blob | null) => {
      busy = false;
      document.removeEventListener("visibilitychange", hurry);
      resolve(blob);
    };
    const hurry = () => {
      if (!busy || document.visibilityState !== "hidden") return;
      const [head, data] = canvas.toDataURL(mime, quality).split(",");
      if (data) done(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: /data:([^;]*)/.exec(head)![1] }));
    };
    const tick = () => {
      if (busy) requestAnimationFrame(tick);
    };
    document.addEventListener("visibilitychange", hurry);
    hurry();
    if (!busy) return;
    tick();
    canvas.toBlob(done, mime, quality);
  });
}
