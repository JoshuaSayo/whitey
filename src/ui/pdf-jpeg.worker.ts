// Encode one page at a time, away from the main thread's idle-task queue.
self.onmessage = async ({ data }: MessageEvent<ImageBitmap>) => {
  try {
    const page = new OffscreenCanvas(data.width, data.height);
    const renderer = page.getContext("bitmaprenderer");
    if (renderer) renderer.transferFromImageBitmap(data);
    else page.getContext("2d")!.drawImage(data, 0, 0);
    self.postMessage(await page.convertToBlob({ type: "image/jpeg", quality: 0.94 }));
  } catch {
    self.postMessage(null);
  } finally {
    data.close();
  }
};
