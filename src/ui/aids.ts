import { screenToWorld, worldToScreen } from "../editor/camera";
import type { Editor } from "../editor/editor";
import { moveHandle, newRuler, type RulerKind, type HandleKey } from "../model/aids";
import type { Vec } from "../model/types";
import { steadySlider, type SteadyTool } from "./steady";
import { ICONS } from "./icons";
import "./aids.css";

const tools: Record<RulerKind, { name: string; icon: string; hint: string; handles: string[] }> = {
  symmetry: {
    name: "Symmetry",
    icon: "M12 2v20M9 5 2 17l7 2M15 5l7 12-7 2",
    hint: "Draw on either side. Both halves undo together.",
    handles: ["Rotate first end", "Rotate second end", "Move mirror"],
  },
  perspective: {
    name: "Perspective",
    icon: "M2 9h20M2 9l7 3v9L2 9l7-6 13 6-13 3M22 9 9 21M9 3v9",
    hint: "Aim toward a dot or draw vertically. One point also allows horizontals.",
    handles: ["First vanishing point", "Second vanishing point"],
  },
  ellipse: {
    name: "Ellipse",
    icon: "M3 18a11 6 -35 1 0 18-12A11 6 -35 1 0 3 18Z",
    hint: "Start close to the oval to trace it. Start farther away for freehand.",
    handles: ["Move oval", "Rotate and resize oval", "Change oval height"],
  },
  curve: {
    name: "Curve",
    icon: "M3 19Q9 -8 21 15M3 19 9 4l12 11M7 2h4v4H7Z",
    hint: "Start near the arc. Drag the middle handle in Adjust to change its bend.",
    handles: ["Start of curve", "End of curve", "Bend curve"],
  },
};
const keys: HandleKey[] = ["a", "b", "c"];
const openPanels = new WeakMap<Editor, () => void>();

export function openAids(ed: Editor, savePrefs: () => void) {
  const existing = openPanels.get(ed);
  if (existing) {
    existing();
    return;
  }
  const overlay = document.createElement("div");
  overlay.className = "aid-overlay";
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("aria-hidden", "true");
  overlay.append(svg);
  const panel = document.createElement("aside");
  panel.className = "aid-panel";
  panel.setAttribute("aria-label", "Drawing aids");
  panel.innerHTML = `<header><strong>Drawing aids</strong><button class="a-min"></button><button aria-label="Close drawing aids">${ICONS.close}</button></header>
 <div class="a-body"><div class="a-pick"></div>
 <div class="a-options"><button class="a-adjust"></button><button class="a-type"></button><button class="a-snap">Snap</button><button class="a-reset" aria-label="Recenter ruler" title="Recenter ruler">⟲</button></div>
 <p role="status"></p><div class="a-steady"></div></div>`;
  const [min, close, adjust, type, snap, reset] = panel.querySelectorAll("button");
  const choices = panel.querySelector(".a-pick")!,
    options = panel.querySelector<HTMLElement>(".a-options")!,
    hint = panel.querySelector("p")!;
  const buttons = new Map<RulerKind, HTMLButtonElement>();
  let adjusting = false,
    small = false,
    lastTool: SteadyTool | undefined,
    level = -1;
  const screen = (p: Vec) => worldToScreen(ed.view, p.x, p.y);
  const world = (x: number, y: number) => screenToWorld(ed.view, x, y);
  const handles = keys.map((key) => {
    const h = document.createElement("button");
    overlay.append(h);
    const move = (x: number, y: number) => {
      if (!ed.ruler) return;
      ed.ruler = moveHandle(ed.ruler, key, world(x, y), ed.view.zoom);
      paint();
    };
    let offset: Vec;
    h.onpointerdown = (e) => {
      if (!ed.ruler || !e.isPrimary || e.button !== 0) return;
      const p = screen(ed.ruler[key]);
      offset = { x: p.x - e.clientX, y: p.y - e.clientY };
      h.setPointerCapture(e.pointerId);
    };
    h.onpointermove = (e) => {
      if (h.hasPointerCapture(e.pointerId)) move(e.clientX + offset.x, e.clientY + offset.y);
    };
    h.onkeydown = (e) => {
      if (!ed.ruler || !["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      const p = screen(ed.ruler[key]),
        n = e.shiftKey ? 10 : 1;
      move(
        p.x + n * (Number(e.key === "ArrowRight") - Number(e.key === "ArrowLeft")),
        p.y + n * (Number(e.key === "ArrowDown") - Number(e.key === "ArrowUp")),
      );
    };
    return h;
  });
  function paint() {
    const r = ed.ruler;
    overlay.hidden = !r;
    if (!r) return;
    const a = screen(r.a),
      b = screen(r.b),
      c = screen(r.c);
    const xy = (p: Vec) => p.x + " " + p.y;
    const path = (d: string, aux = false) => `<path d="${d}" class="${aux ? "a-aux" : "a-line"}"/>`;
    const span = Math.hypot(ed.viewportW, ed.viewportH) * 2;
    const rail = (base: Vec, angle: number) => {
      const x = span * Math.cos(angle),
        y = span * Math.sin(angle);
      return "M" + (base.x - x) + " " + (base.y - y) + "l" + 2 * x + " " + 2 * y;
    };
    let html = "";
    if (r.kind === "symmetry") html = path(rail(c, Math.atan2(b.y - a.y, b.x - a.x)));
    if (r.kind === "perspective") {
      html = path("M0 " + a.y + "H" + ed.viewportW);
      for (const p of r.twoPoint ? [a, b] : [a]) {
        for (let i = 1; i < 12; i++) html += path(rail(p, (i * Math.PI) / 12), true);
        html += `<circle cx="${p.x}" cy="${p.y}" r="5"/>`;
      }
    }
    if (r.kind === "curve") html = path("M" + xy(a) + "Q" + xy(c) + " " + xy(b));
    if (r.kind === "ellipse") {
      const rx = Math.hypot(b.x - a.x, b.y - a.y),
        ry = Math.hypot(c.x - a.x, c.y - a.y);
      html = `<ellipse class="a-line" cx="${a.x}" cy="${a.y}" rx="${rx}" ry="${ry}" transform="rotate(${(Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI} ${xy(a)})"/>`;
    }
    if (adjusting && (r.kind === "curve" || r.kind === "ellipse"))
      html += path("M" + xy(b) + "L" + xy(r.kind === "curve" ? c : a) + " " + xy(r.kind === "curve" ? a : c), true);
    svg.innerHTML = html;
    handles.forEach((h, i) => {
      const name = tools[r.kind].handles[i];
      h.hidden = !adjusting || !name || (i === 1 && r.kind === "perspective" && !r.twoPoint);
      if (h.hidden) return;
      const p = screen(r[keys[i]]);
      h.setAttribute("aria-label", name);
      h.title = name;
      h.style.left = p.x + "px";
      h.style.top = p.y + "px";
    });
  }
  function refresh() {
    const r = ed.ruler;
    const tool = ed.tool === "highlighter" ? "highlighter" : "pen";
    if (lastTool !== tool || level !== ed.activeSteady) {
      lastTool = tool;
      level = ed.activeSteady;
      panel.querySelector(".a-steady")!.replaceChildren(
        steadySlider(tool, level, (value) => {
          ed.setSteady(tool, value);
          level = value;
          savePrefs();
        }),
      );
    }
    panel.classList.toggle("small", small);
    panel.classList.toggle("adjusting", adjusting);
    min.textContent = small ? "+" : "−";
    min.setAttribute("aria-label", (small ? "Expand" : "Minimize") + " drawing aids");
    panel.querySelector("strong")!.textContent = small && r ? tools[r.kind].name : "Drawing aids";
    buttons.forEach((b, k) => b.setAttribute("aria-pressed", String(r?.kind === k)));
    options.hidden = !r;
    type.hidden = r?.kind !== "perspective";
    type.textContent = r?.twoPoint ? "2 points" : "1 point";
    type.title = r?.twoPoint ? "Use one vanishing point" : "Use two vanishing points";
    snap.hidden = r?.kind === "symmetry";
    snap.setAttribute("aria-pressed", String(!!r?.snap));
    adjust.textContent = adjusting ? "Done adjusting" : "Adjust ruler";
    adjust.setAttribute("aria-pressed", String(adjusting));
    hint.textContent = !r
      ? "Choose a ruler or just smooth your lines below."
      : adjusting
        ? "Drag the dots or use arrow keys. Recenter with ↺."
        : ed.tool !== "pen" && ed.tool !== "highlighter"
          ? "Switch to the pen or highlighter to draw."
          : !r.snap
            ? "Snap is off. Use the guide to draw freehand."
            : tools[r.kind].hint;
    paint();
  }
  function place(k: RulerKind) {
    const w = ed.viewportW,
      h = ed.viewportH;
    const r = newRuler(k, world(w / 2, h / 2), Math.min(w * 0.3, h * 0.26) / ed.view.zoom);
    if (ed.ruler?.kind === k) {
      r.snap = ed.ruler.snap;
      r.twoPoint = ed.ruler.twoPoint;
    }
    ed.ruler = r;
    if (ed.tool !== "pen" && ed.tool !== "highlighter") {
      ed.setTool("pen");
      savePrefs();
    }
  }
  for (const k of Object.keys(tools) as RulerKind[]) {
    const t = tools[k],
      b = document.createElement("button");
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${t.icon}"/></svg>${t.name}`;
    b.onclick = () => {
      if (ed.ruler?.kind === k) ed.ruler = undefined;
      else place(k);
      adjusting = false;
      refresh();
    };
    choices.append(b);
    buttons.set(k, b);
  }
  adjust.onclick = () => {
    adjusting = !adjusting;
    refresh();
  };
  type.onclick = () => {
    const r = ed.ruler;
    if (!r) return;
    const center = world(ed.viewportW / 2, ed.viewportH / 2);
    ed.ruler = r.twoPoint
      ? { ...r, twoPoint: false, a: { ...r.a, x: center.x } }
      : newRuler("perspective", center, Math.min(ed.viewportW * 0.3, ed.viewportH * 0.26) / ed.view.zoom);
    ed.ruler = { ...ed.ruler, snap: r.snap, a: { ...ed.ruler.a, y: r.a.y }, b: { ...ed.ruler.b, y: r.a.y } };
    refresh();
  };
  snap.onclick = () => {
    if (ed.ruler) ed.ruler = { ...ed.ruler, snap: !ed.ruler.snap };
    refresh();
  };
  reset.onclick = () => {
    if (ed.ruler) place(ed.ruler.kind);
    refresh();
  };
  min.onclick = () => {
    small = !small;
    refresh();
  };
  const off = ed.onChange((k) => {
    if (k.has("load") || ed.readOnly || ed.presenting) return done();
    if (k.has("tool")) refresh();
    else if (k.has("view")) paint();
  });
  function done() {
    off();
    resize.disconnect();
    panel.remove();
    overlay.remove();
    ed.ruler = undefined;
    openPanels.delete(ed);
  }
  close.onclick = done;
  openPanels.set(ed, () => {
    small = false;
    adjusting = false;
    refresh();
    min.focus();
  });
  document.body.append(overlay, panel);
  const toolbar = document.getElementById("toolbar");
  const position = () => {
    const bar = toolbar?.getBoundingClientRect();
    const top = bar && bar.width > bar.height && bar.y < innerHeight / 3 ? bar.bottom + 8 : 60;
    panel.style.setProperty("--aid-top", Math.min(top, innerHeight * 0.33) + "px");
  };
  const resize = new ResizeObserver(position);
  if (toolbar) resize.observe(toolbar);
  resize.observe(document.documentElement);
  position();
  refresh();
}
