import { fullCrop, recrop } from "../model/masks";
import type { Crop, ImageItem } from "../model/types";
import { cropPath } from "../render/masks";
import type { StudioDeps } from "./export";
import { ICONS } from "./icons";

const clamp = (n: number, min = 0, max = 1) => Math.max(min, Math.min(n, max));
const mirror = (r: Crop, im: ImageItem): Crop => ({
  ...r,
  x: im.flipX ? Math.max(0, 1 - r.x - r.w) : r.x,
  y: im.flipY ? Math.max(0, 1 - r.y - r.h) : r.y,
  path: r.path?.map((v, i) => ((i % 2 ? im.flipY : im.flipX) ? 1 - v : v)),
});

export async function cropPicture(d: StudioDeps, im: ImageItem) {
  const { editor: ed, assets, ui } = d;
  await assets.whenLoaded([im.src]);
  const bmp = assets.bitmap(im.src);
  if (!bmp) return ui.toast("The original picture is unavailable.");
  if (!ed.items.includes(im) || ed.readOnly) return;
  ui.openDialog((root, close) => {
    root.classList.add("art-dialog", "crop-editor");
    root.innerHTML = `<header><h2>${ICONS.crop} Crop picture</h2><button aria-label="Cancel crop">${ICONS.close}</button></header>
      <div class="art-tools">
        <div class="art-switch"><button data-kind="box">Box</button><button data-kind="circle">Circle</button><button data-kind="free">Freehand</button></div>
        <select aria-label="Aspect ratio"><option value="0">Free ratio</option><option value="1">Square · 1∶1</option><option value="0.8">Portrait · 4∶5</option><option value="1.7777777777777777">Wide · 16∶9</option><option value=".5625">Story · 9∶16</option></select>
      </div>
      <div class="art-stage"><canvas aria-label="Crop preview"></canvas></div>
      <label class="art-zoom">Zoom<input type="range" min="100" max="800" step="1" aria-label="Crop zoom"><output></output></label>
      <small role="status"></small>
      <footer><button class="restore secondary">Restore original</button><button class="primary">Apply crop</button></footer>`;
    const canvas = root.querySelector("canvas")!,
      ctx = canvas.getContext("2d")!;
    const zoom = root.querySelector("input")!,
      ratio = root.querySelector("select")!;
    const apply = root.querySelector<HTMLButtonElement>(".primary")!;
    const buttons = root.querySelectorAll<HTMLButtonElement>("[data-kind]");
    const original = recrop(im);
    const aspect = original.w / original.h;
    const k = Math.min(1180 / original.w, 730 / original.h);
    canvas.width = Math.max(2, Math.round(original.w * k));
    canvas.height = Math.max(2, Math.round(original.h * k));
    const W = canvas.width,
      H = canvas.height;
    let box = mirror(im.crop ?? fullCrop(), im);
    let outline = box.kind === "free" ? box.path : undefined;
    let tracing: number[] = [];
    let drag: { x: number; y: number; initial: Crop; handle: number; id: number } | undefined;
    const corners = () => [
      [box.x, box.y],
      [box.x + box.w, box.y],
      [box.x, box.y + box.h],
      [box.x + box.w, box.y + box.h],
    ];
    function draw() {
      const ready = box.kind !== "free" || !!box.path;
      const x = box.x * W,
        y = box.y * H,
        w = box.w * W,
        h = box.h * H;
      ctx.clearRect(0, 0, W, H);
      ctx.save();
      ctx.translate(im.flipX ? W : 0, im.flipY ? H : 0);
      ctx.scale(im.flipX ? -1 : 1, im.flipY ? -1 : 1);
      ctx.drawImage(bmp!, 0, 0, W, H);
      ctx.restore();
      const path = ready ? cropPath(box, x, y, w, h) : new Path2D();
      const shade = new Path2D();
      shade.rect(0, 0, W, H);
      shade.addPath(path);
      ctx.fillStyle = ready ? "rgba(26,20,45,.61)" : "rgba(26,20,45,.22)";
      ctx.fill(shade, "evenodd");
      const scale = W / Math.max(1, canvas.getBoundingClientRect().width);
      ctx.lineWidth = 1.6 * scale;
      ctx.strokeStyle = "#fff";
      ctx.stroke(path);
      if (ready) {
        ctx.save();
        ctx.clip(path, "evenodd");
        ctx.strokeStyle = "#fff9";
        ctx.lineWidth = 0.8 * scale;
        ctx.beginPath();
        for (const n of [1 / 3, 2 / 3]) {
          ctx.moveTo(x + w * n, y);
          ctx.lineTo(x + w * n, y + h);
          ctx.moveTo(x, y + h * n);
          ctx.lineTo(x + w, y + h * n);
        }
        ctx.stroke();
        ctx.restore();
        for (const [u, v] of corners()) {
          ctx.beginPath();
          ctx.arc(u * W, v * H, 5 * scale, 0, 2 * Math.PI);
          ctx.fillStyle = "#7351ec";
          ctx.fill();
          ctx.stroke();
        }
      }
      if (tracing.length) {
        ctx.beginPath();
        for (let i = 0; i < tracing.length; i += 2) ctx.lineTo(tracing[i] * W, tracing[i + 1] * H);
        ctx.stroke();
      }
      buttons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.kind === box.kind)));
      ratio.disabled = box.kind !== "box";
      zoom.disabled = !ready;
      zoom.value = String(100 / Math.max(box.w, box.h));
      root.querySelector("output")!.textContent = Math.round(100 / Math.max(box.w, box.h)) + "%";
      root.querySelector("small")!.textContent = !ready
        ? "Trace a closed area with your pen or finger."
        : "Drag inside to reposition. Pull a corner to resize." + (box.kind === "free" ? " Tap Freehand to redraw." : "");
      apply.disabled = !ready;
    }
    function fit(r: number) {
      const width = Math.min(1, r / aspect),
        height = Math.min(1, aspect / r);
      box = { ...box, x: (1 - width) / 2, y: (1 - height) / 2, w: width, h: height };
    }
    buttons.forEach(
      (b) =>
        (b.onclick = () => {
          box = { ...fullCrop(), kind: b.dataset.kind as Crop["kind"] };
          outline = undefined;
          ratio.value = "0";
          if (box.kind === "circle") fit(1);
          draw();
        }),
    );
    ratio.onchange = () => {
      if (+ratio.value) fit(+ratio.value);
      draw();
    };
    zoom.oninput = () => {
      const factor = 100 / +zoom.value / Math.max(box.w, box.h);
      const w = box.w * factor,
        h = box.h * factor;
      box = { ...box, x: clamp(box.x + (box.w - w) / 2, 0, 1 - w), y: clamp(box.y + (box.h - h) / 2, 0, 1 - h), w, h };
      draw();
    };
    function point(e: PointerEvent) {
      const r = canvas.getBoundingClientRect();
      return { x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) };
    }
    canvas.onpointerdown = (e) => {
      if (drag) return;
      canvas.setPointerCapture(e.pointerId);
      const { x, y } = point(e);
      const r = canvas.getBoundingClientRect();
      const handle = corners().findIndex(([u, v]) => Math.hypot((x - u) * r.width, (y - v) * r.height) < 18);
      drag = { x, y, initial: box, handle, id: e.pointerId };
      if (box.kind === "free" && !outline) tracing = [x, y];
    };
    canvas.onpointermove = (e) => {
      if (!drag || drag.id !== e.pointerId) return;
      const { x, y } = point(e);
      const { initial: t, handle: i } = drag;
      if (tracing.length) {
        if (tracing.length < 4096) tracing.push(x, y);
      } else if (i < 0) {
        box = { ...t, x: clamp(t.x + x - drag.x, 0, 1 - t.w), y: clamp(t.y + y - drag.y, 0, 1 - t.h) };
      } else {
        const ax = i % 2 ? t.x : t.x + t.w,
          ay = i > 1 ? t.y : t.y + t.h;
        const maxW = i % 2 ? 1 - ax : ax,
          maxH = i > 1 ? 1 - ay : ay;
        let w = clamp(i % 2 ? x - ax : ax - x, 0.01, maxW),
          h = clamp(i > 1 ? y - ay : ay - y, 0.01, maxH);
        if (box.kind !== "box" || +ratio.value) {
          const a = t.w / t.h;
          w = Math.min(Math.max(w, h * a), maxW, maxH * a);
          h = w / a;
        }
        box = { ...t, x: i % 2 ? ax : ax - w, y: i > 1 ? ay : ay - h, w, h };
      }
      draw();
    };
    canvas.onpointerup = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      if (tracing.length >= 6) {
        const xs = tracing.filter((_, i) => !(i % 2)),
          ys = tracing.filter((_, i) => i % 2);
        const x = Math.min(...xs),
          y = Math.min(...ys),
          w = Math.max(...xs) - x,
          h = Math.max(...ys) - y;
        if (w > 0.01 && h > 0.01) {
          outline = tracing.map((v, i) => clamp(i % 2 ? (v - y) / h : (v - x) / w));
          box = { kind: "free", x, y, w, h, path: outline };
        }
      }
      tracing = [];
      drag = undefined;
      draw();
    };
    canvas.onpointercancel = () => {
      if (drag) box = drag.initial;
      tracing = [];
      drag = undefined;
      draw();
    };
    const finish = (crop?: Crop) => {
      if (ed.items.includes(im))
        ed.commit(
          ed.items.map((i) => (i === im ? recrop(im, crop) : i)),
          crop ? "Crop picture" : "Restore picture",
        );
      close();
    };
    root.querySelector<HTMLButtonElement>(".restore")!.onclick = () => finish();
    root.querySelector("button")!.onclick = close;
    apply.onclick = () => finish(mirror(box, im));
    requestAnimationFrame(draw);
  });
}
