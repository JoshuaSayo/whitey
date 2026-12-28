import { coverBetween, coverIndex, inPicture, MAX_COVERS } from "../model/covers";
import type { Cover, ImageItem, Vec } from "../model/types";
import type { StudioDeps } from "./export";
import { ICONS } from "./icons";

/** Moving less than this (screen px) is a tap. */
const TAP = 6;

/** The window to draw study covers on a picture: drag to add one, tap one to take it off. */
export async function editCovers({ editor: ed, assets, renderer, ui }: StudioDeps, im: ImageItem): Promise<void> {
  await assets.whenLoaded([im.src]);
  if (!assets.bitmap(im.src)) return void ui.toast("The original picture is unavailable.");
  if (!ed.items.includes(im) || ed.readOnly) return;
  ui.openDialog((root, close) => {
    root.classList.add("art-dialog", "crop-editor");
    root.innerHTML = `<header><h2>${ICONS.study} Study covers</h2><button aria-label="Cancel covers">${ICONS.close}</button></header>
      <div class="art-stage"><canvas aria-label="Picture to cover"></canvas></div>
      <small role="status"></small>
      <footer><button class="clear secondary">Remove all</button><button class="primary">Done</button></footer>`;
    const canvas = root.querySelector("canvas")!, ctx = canvas.getContext("2d")!;
    const clear = root.querySelector<HTMLButtonElement>(".clear")!;
    // As it is on the board, but upright. Without its id every cover counts as closed.
    const { rot: _rot, opacity: _opacity, panelId: _panel, cut: _cut, ...rest } = im;
    const bare: ImageItem = { ...rest, id: "", covers: undefined };
    const before: readonly Cover[] = im.covers ?? [];
    let covers = before;
    let drag: { id: number; from: Vec; to: Vec; sx: number; sy: number; moved: boolean } | undefined;
    const k = Math.min(1180 / im.w, 730 / im.h);
    canvas.width = Math.max(2, Math.round(im.w * k));
    canvas.height = Math.max(2, Math.round(im.h * k));

    const drawn = () => (drag?.moved ? coverBetween(inPicture(bare, drag.from), inPicture(bare, drag.to)) : null);
    function draw() {
      const next = drawn();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(k, 0, 0, k, -im.x * k, -im.y * k);
      renderer.drawItem(ctx, bare);
      // Covers let a little through here, to see what they hide.
      ctx.globalAlpha = 0.8;
      renderer.drawItem(ctx, { ...bare, covers: next ? [...covers, next] : covers });
      ctx.globalAlpha = 1;
      clear.disabled = !covers.length;
      root.querySelector("small")!.textContent = covers.length >= MAX_COVERS
        ? `That's ${MAX_COVERS} covers, the most a picture can have.`
        : covers.length ? "Drag to add another. Tap a cover to take it off." : "Drag over each part you want to hide.";
    }
    const point = (e: PointerEvent): Vec => {
      const r = canvas.getBoundingClientRect();
      const at = (v: number) => Math.max(0, Math.min(1, v));
      return { x: im.x + at((e.clientX - r.left) / r.width) * im.w, y: im.y + at((e.clientY - r.top) / r.height) * im.h };
    };
    canvas.onpointerdown = (e) => {
      if (drag || e.button !== 0) return;
      canvas.setPointerCapture(e.pointerId);
      const p = point(e);
      drag = { id: e.pointerId, from: p, to: p, sx: e.clientX, sy: e.clientY, moved: false };
    };
    canvas.onpointermove = (e) => {
      if (drag?.id !== e.pointerId) return;
      drag.moved ||= Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > TAP;
      drag.to = point(e);
      draw();
    };
    canvas.onpointerup = (e) => {
      if (drag?.id !== e.pointerId) return;
      const next = drawn();
      if (next && covers.length < MAX_COVERS) covers = [...covers, next];
      else if (!drag.moved) {
        const hit = coverIndex({ ...bare, covers }, drag.from);
        covers = covers.filter((_, i) => i !== hit);
      }
      drag = undefined;
      draw();
    };
    canvas.onpointercancel = () => {
      drag = undefined;
      draw();
    };
    clear.onclick = () => {
      covers = [];
      draw();
    };
    root.querySelector("button")!.onclick = close;
    root.querySelector<HTMLButtonElement>(".primary")!.onclick = () => {
      if (covers !== before && ed.items.includes(im)) {
        // Numbers of open covers no longer fit.
        renderer.setCovers(im, false);
        const { covers: _old, ...plain } = im;
        ed.commit(ed.items.map((i) => (i === im ? { ...plain, ...(covers.length ? { covers } : {}) } : i)), "Study covers");
        if (covers.length && !im.covers) ui.toast("Tap a cover to see what's under it. Tap again to hide it.", 4500).classList.add("covers-hint");
      }
      close();
    };
    requestAnimationFrame(draw);
  });
}
