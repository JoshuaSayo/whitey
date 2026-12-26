import { screenToWorld, zoomAt } from "../editor/camera";
import { balloonFromLine } from "../model/drawn-balloon";
import type { Vec } from "../model/types";
import type { StudioDeps } from "./export";
import { editLetter } from "./lettering";
import "./place-section.css";
import "./draw-balloon.css";

const HINT = "Draw its outline in one line. Whitey joins the ends and adds the tail.";

/** Draw the form of a balloon over the board, then write in it. The board changes only once it is placed. */
export function drawBalloon(d: StudioDeps): void {
  const { ui, editor: ed } = d, board = ed.items;
  if (ed.readOnly || ed.presenting) return;
  ui.openDialog((root, close) => {
    root.classList.add("place-section", "draw-balloon");
    root.innerHTML = `
      <div class="placement-stage" tabindex="0" autofocus role="group" aria-label="Draw a balloon" aria-describedby="balloon-hint"><canvas aria-hidden="true"></canvas></div>
      <div class="placement-controls"><div><strong>Draw your own balloon</strong><span id="balloon-hint" role="status">${HINT}</span></div><button class="secondary">Cancel</button></div>`;
    const stage = root.querySelector<HTMLElement>(".placement-stage")!, canvas = root.querySelector("canvas")!;
    const hint = root.querySelector<HTMLElement>("#balloon-hint")!;
    let line: Vec[] = [], pointer: number | undefined;

    function paint() {
      const ratio = Math.min(devicePixelRatio, 2), ctx = canvas.getContext("2d")!;
      const width = Math.round(stage.clientWidth * ratio), height = Math.round(stage.clientHeight * ratio);
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, width, height);
      if (!line.length) return;
      const k = ed.view.zoom * ratio;
      ctx.setTransform(k, 0, 0, k, -ed.view.x * k, -ed.view.y * k);
      ctx.lineCap = ctx.lineJoin = "round";
      ctx.beginPath();
      for (const p of line) ctx.lineTo(p.x, p.y);
      ctx.fillStyle = "#ffffffb0";
      ctx.fill();
      ctx.lineWidth = 3 / ed.view.zoom;
      ctx.strokeStyle = "#28233b";
      ctx.stroke();
    }
    stage.onpointerdown = (e) => {
      if (e.button !== 0 || !e.isPrimary || pointer !== undefined) return;
      e.preventDefault();
      stage.setPointerCapture(e.pointerId);
      pointer = e.pointerId;
      line = [screenToWorld(ed.view, e.clientX, e.clientY)];
    };
    stage.onpointermove = (e) => {
      if (e.pointerId !== pointer) return;
      const all = e.getCoalescedEvents?.() ?? [];
      for (const p of all.length ? all : [e]) line.push(screenToWorld(ed.view, p.clientX, p.clientY));
      paint();
    };
    const drop = (say: string) => {
      pointer = undefined;
      line = [];
      hint.textContent = say;
      paint();
    };
    stage.onpointerup = (e) => {
      if (e.pointerId !== pointer) return;
      pointer = undefined;
      const drawn = balloonFromLine(line, true);
      const small = !drawn || Math.max(drawn.box.maxX - drawn.box.minX, drawn.box.maxY - drawn.box.minY) * ed.view.zoom < 24;
      if (small) return drop("There’s no room for words in that. Draw a bigger, rounder outline.");
      if (ed.items !== board || ed.readOnly) return close();
      close();
      editLetter(d, "own", undefined, drawn);
    };
    stage.onpointercancel = stage.onlostpointercapture = () => pointer !== undefined && drop(HINT);
    stage.addEventListener("wheel", (e) => {
      e.preventDefault();
      if (pointer === undefined) ed.setView(zoomAt(ed.view, e.clientX, e.clientY, Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) / 300)));
    }, { passive: false });
    root.onkeydown = (e) => {
      e.stopPropagation();
      if (e.key !== "Escape") return;
      e.preventDefault();
      close();
    };
    root.querySelector<HTMLButtonElement>(".secondary")!.onclick = close;
  });
}
