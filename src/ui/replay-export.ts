import { frameView } from "../model/framing";
import { GifWriter } from "../model/gif";
import type { Timeline } from "../model/replay";
import type { ReplayFormat } from "../model/export";
import type { Renderer } from "../render/renderer";

export const ratios = { landscape: [1280, 720], square: [960, 960], portrait: [720, 1280] };
export type Ratio = keyof typeof ratios;
const codecs = {
  mp4: ["video/mp4;codecs=avc1.42E01F", "video/mp4"],
  webm: ["video/webm;codecs=vp8", "video/webm"],
};
function codec(format: keyof typeof codecs) {
  return typeof MediaRecorder !== "undefined" && typeof HTMLCanvasElement.prototype.captureStream === "function"
    ? codecs[format].find(c => MediaRecorder.isTypeSupported(c)) : undefined;
}
const bitrate = 3200000;
export async function availableFormats(): Promise<ReplayFormat[]> {
  if (typeof VideoEncoder !== "undefined") {
    try {
      const { canEncodeVideo } = await import("mediabunny");
      const options = { width: 1280, height: 720, bitrate };
      const result: ReplayFormat[] = [];
      if (await canEncodeVideo("avc", options)) result.push("mp4");
      if (await canEncodeVideo("vp8", options)) result.push("webm");
      return [...result, "gif"];
    } catch { return ["gif"]; }
  }
  const formats: ReplayFormat[] = [];
  if (codec("mp4")) formats.push("mp4");
  if (codec("webm")) formats.push("webm");
  return [...formats, "gif"];
}

export function drawReplay(canvas: HTMLCanvasElement, timeline: Timeline, renderer: Renderer,
    paper: string, fraction: number, reveal: boolean) {
  const { width: w, height: h } = canvas;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, w, h);
  if (!timeline.art.length) return;
  const end = reveal ? .89 : 1;
  const ms = Math.min(1, fraction / end) * timeline.length;
  const frame = frameView(timeline.bounds, w, h, Math.min(w, h) * .08);
  const items = timeline.at(ms);
  ctx.save();
  // Gently pull back to the finished artwork. No watermarks or UI in the clip.
  const k = reveal ? 1 + .065 * Math.min(1, (1 - fraction) / (1 - end)) ** 2 : 1;
  ctx.translate(w * (1 - k) / 2, h * (1 - k) / 2);
  ctx.scale(frame.zoom * k, frame.zoom * k);
  ctx.translate(-frame.x, -frame.y);
  renderer.drawItemsAt(ctx, items, frame.zoom * k);
  ctx.restore();
}

const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
export async function renderReplay(format: ReplayFormat, ratio: Ratio, duration: number, palette: string[],
    paint: (canvas: HTMLCanvasElement, f: number) => void, signal: AbortSignal) {
  const canvas = document.createElement("canvas");
  const [w, h] = ratios[ratio];
  canvas.width = w;
  canvas.height = h;
  signal.throwIfAborted();
  if (format === "gif") {
    canvas.width = Math.round(480 * w / Math.max(w, h));
    canvas.height = Math.round(480 * h / Math.max(w, h));
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    const gif = new GifWriter(canvas.width, canvas.height, palette);
    const count = Math.max(2, Math.min(480, Math.ceil(duration / 125)));
    const time = (i: number) => Math.round(duration * i / count / 10);
    if (time(1) > 65534) throw Error("Choose a shorter clip for GIF.");
    for (let i = 0; i < count; i++) {
      signal.throwIfAborted();
      paint(canvas, i / (count - 1));
      gif.add(ctx.getImageData(0, 0, canvas.width, canvas.height).data, time(i+1) - time(i));
      await wait(0);
    }
    return gif.finish();
  }

  // Give the encoder explicit timestamps. Slow machines can take longer to
  // finish, but each frame still occupies its exact position in the clip.
  if (typeof VideoEncoder !== "undefined") {
    const { BufferTarget, CanvasSource, Mp4OutputFormat, WebMOutputFormat, Output } = await import("mediabunny");
    const target = new BufferTarget();
    const output = new Output({ format: format === "mp4" ? new Mp4OutputFormat() : new WebMOutputFormat(), target });
    let size = 0;
    const source = new CanvasSource(canvas, { codec: format === "mp4" ? "avc" : "vp8", bitrate,
      onEncodedPacket(packet) { size += packet.byteLength; } });
    const count = Math.max(2, Math.round(duration * 24 / 1000));
    const step = duration / count / 1000;
    output.addVideoTrack(source);
    try {
      await output.start();
      for (let i = 0; i < count; i++) {
        signal.throwIfAborted();
        if (size > 96 * 1024 * 1024) throw Error("Video is too large. Choose a shorter length.");
        paint(canvas, i / (count - 1));
        await source.add(i * step, step);
        if (i % 8 === 0) await wait(0);
      }
      await output.finalize();
    } catch (error) {
      await output.cancel().catch(() => {});
      throw error;
    }
    if (!target.buffer?.byteLength) throw Error("Couldn’t create this video. Try another format.");
    return new Uint8Array(target.buffer);
  }

  // Older WebViews may only expose real-time stream recording.
  const mimeType = codec(format);
  if (!mimeType) throw Error("This format isn’t available here. Try GIF.");
  paint(canvas, 0);
  const stream = canvas.captureStream(24);
  let recorder: MediaRecorder | undefined;
  try {
    const rec = recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 3200000 });
    const parts: Blob[] = [];
    let size = 0, error = "";
    const done = new Promise<void>(resolve => {
      rec.ondataavailable = e => {
        size += e.data.size;
        if (size > 96 * 1024 * 1024) error = "Video is too large. Choose a shorter length.";
        else if (e.data.size) parts.push(e.data);
      };
      rec.onerror = () => { error = "The video encoder stopped. Try a different format."; resolve(); };
      rec.onstop = () => resolve();
    });
    rec.start(1000);
    const start = performance.now();
    while (!error) {
      signal.throwIfAborted();
      const fraction = Math.min(1, (performance.now() - start) / duration);
      paint(canvas, fraction);
      if (fraction >= 1) break;
      await wait(1000 / 24);
    }
    await wait(85);
    if (rec.state !== "inactive") rec.stop();
    await Promise.race([done, wait(8000).then(() => { throw Error("Encoder timed out. Try GIF."); })]);
    if (error || !parts.length) throw Error(error || "No video was produced. Try another format.");
    return new Uint8Array(await new Blob(parts, { type: mimeType }).arrayBuffer());
  } finally {
    if (recorder && recorder.state !== "inactive") recorder.stop();
    stream.getTracks().forEach(t => t.stop());
  }
}
