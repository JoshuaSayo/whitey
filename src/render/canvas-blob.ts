/**
 * canvas.toBlob, without the wait. Chromium encodes when the page is idle, and an Android
 * WebView that has nothing to draw never says it is: each picture then takes 4 seconds.
 * Asking for frames until it is done brings that down to a few milliseconds.
 */
export function canvasBlob(canvas: HTMLCanvasElement, mime: string, quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    let busy = true;
    const tick = () => {
      if (busy) requestAnimationFrame(tick);
    };
    tick();
    canvas.toBlob((blob) => {
      busy = false;
      resolve(blob);
    }, mime, quality);
  });
}
