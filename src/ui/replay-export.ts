import { frameView } from "../model/framing";
import { GifWriter } from "../model/gif";
import type { Timeline } from "../model/replay";
import type { ReplayFormat } from "../model/export";
import type { Renderer } from "../render/renderer";
import { resolutions, videoLimit, videoProfile, type Ratio, type Resolution } from "../model/video";

const codecs = {
  mp4: ["video/mp4;codecs=avc1.42E01F", "video/mp4"],
  webm: ["video/webm;codecs=vp8", "video/webm"],
};
function codec(format: keyof typeof codecs) {
  return typeof MediaRecorder !== "undefined" && typeof HTMLCanvasElement.prototype.captureStream === "function"
    ? codecs[format].find(c => MediaRecorder.isTypeSupported(c)) : undefined;
}
export type VideoFormat = Exclude<ReplayFormat, "gif">;
type VideoChoices = Record<VideoFormat, Resolution[]>;
const videoCodec = (format: VideoFormat) => format === "mp4" ? "avc" : "vp8";

export async function availableSizes(ratio: Ratio, duration: number): Promise<VideoChoices> {
  const result: VideoChoices = { mp4: [], webm: [] };
  const formats = ["mp4", "webm"] as const;
  // MediaRecorder only reports a MIME type. Never promise higher resolutions
  // from that check alone, or silently rescale an export on a slower device.
  if (typeof VideoEncoder === "undefined") {
    for (const format of formats) if (codec(format)) result[format].push(720);
    return result;
  }
  try {
    const { canEncodeVideo } = await import("mediabunny");
    for (const format of formats) {
      for (const size of resolutions) {
        // Let the system choose hardware acceleration or a software encoder.
        const profile = videoProfile(ratio, size, duration);
        if (await canEncodeVideo(videoCodec(format), profile).catch(() => false)) result[format].push(size);
      }
    }
  } catch { /* GIF remains available if this engine cannot load the video module. */ }
  return result;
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
    paint: (canvas: HTMLCanvasElement, f: number) => void, signal: AbortSignal, size: Resolution = 720) {
  signal.throwIfAborted();
  const canvas = document.createElement("canvas");
  try {
    return await encode(canvas, format, ratio, duration, palette, paint, signal, size);
  } finally {
    // Release the UHD backing store on completion, failure and cancellation.
    canvas.width = canvas.height = 0;
  }
}

async function encode(canvas: HTMLCanvasElement, format: ReplayFormat, ratio: Ratio, duration: number,
    palette: string[], paint: (canvas: HTMLCanvasElement, f: number) => void, signal: AbortSignal, resolution: Resolution) {
  const profile = videoProfile(ratio, resolution, duration);
  const { width: w, height: h, bitrate, frameRate } = profile;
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

  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("Not enough memory for this video. Choose a smaller size.");
  // Give the encoder explicit timestamps. Slow machines can take longer to
  // finish, but each frame still occupies its exact position in the clip.
  if (typeof VideoEncoder !== "undefined") {
    const { BufferTarget, CanvasSource, Mp4OutputFormat, WebMOutputFormat, Output, canEncodeVideo } = await import("mediabunny");
    if (!await canEncodeVideo(videoCodec(format), profile)) throw Error("Choose a supported size or another format.");
    signal.throwIfAborted();
    const target = new BufferTarget();
    const output = new Output({ format: format === "mp4" ? new Mp4OutputFormat() : new WebMOutputFormat(), target });
    let size = 0;
    const source = new CanvasSource(canvas, { codec: videoCodec(format), bitrate,
      onEncodedPacket(packet) { size += packet.byteLength; } });
    const count = Math.max(2, Math.round(duration * frameRate / 1000));
    const step = duration / count / 1000;
    output.addVideoTrack(source, { frameRate });
    try {
      await output.start();
      for (let i = 0; i < count; i++) {
        signal.throwIfAborted();
        if (size > videoLimit) throw Error("Video is too large. Choose a shorter length.");
        paint(canvas, i / (count - 1));
        if (ctx.isContextLost?.()) throw Error("The drawing surface was lost. Try a smaller video size.");
        await source.add(i * step, step);
        if (resolution >= 1440 || i % 8 === 0) await wait(0);
      }
      signal.throwIfAborted();
      if (size > videoLimit) throw Error("Video is too large. Choose a shorter length or smaller size.");
      await output.finalize();
    } catch (error) {
      await output.cancel().catch(() => {});
      if (error instanceof DOMException && !signal.aborted) {
        throw Error("The video encoder stopped. Try a smaller size or another format.");
      }
      throw error;
    }
    if (!target.buffer?.byteLength) throw Error("Couldn’t create this video. Try another format.");
    if (target.buffer.byteLength > videoLimit) throw Error("Video is too large. Choose a shorter length or smaller size.");
    return new Uint8Array(target.buffer);
  }

  // Older WebViews may only expose real-time stream recording.
  if (resolution !== 720) throw Error("This device only supports the compact video size.");
  const mimeType = codec(format);
  if (!mimeType) throw Error("This format isn’t available here. Try GIF.");
  paint(canvas, 0);
  const stream = canvas.captureStream(24);
  let recorder: MediaRecorder | undefined;
  try {
    const rec = recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: bitrate });
    const parts: Blob[] = [];
    let size = 0, error = "";
    const done = new Promise<void>(resolve => {
      rec.ondataavailable = e => {
        size += e.data.size;
        if (size > videoLimit) error = "Video is too large. Choose a shorter length.";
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
