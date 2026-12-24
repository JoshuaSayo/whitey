/** Check the *actual* destination surface, avoiding a second full-size allocation. */
export function checkedSurface(canvas: HTMLCanvasElement, alpha = true, willReadFrequently = false) {
  const { width, height } = canvas;
  const ctx = canvas.getContext("2d", { alpha, willReadFrequently });
  if (!ctx || !width || !height || ctx.isContextLost?.()) throw Error("Choose a smaller size or export slices.");
  if (width * height >= 2_000_000 || Math.max(width, height) >= 4096) {
    try {
      ctx.fillStyle = "#ff0000";
      ctx.fillRect(width - 1, height - 1, 1, 1);
      const test = ctx.getImageData(width - 1, height - 1, 1, 1).data;
      if (test[0] < 245 || test[3] !== 255) throw Error();
      ctx.clearRect(width - 1, height - 1, 1, 1);
    } catch {
      canvas.width = canvas.height = 0;
      throw Error("This device could not draw at that size. Try a smaller size or export slices.");
    }
  }
  return ctx;
}
