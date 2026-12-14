// A disposable screen-space overlay. Presentation gestures never reach board
// items, the export canvas, clipboard, undo history or the file serializer.
import type { Vec } from "../model/types";

const modes = { pan: "Move board", laser: "Laser", ink: "Fading ink", spot: "Spotlight", hidden: "Hidden" };
type Mode = keyof typeof modes;
type Mark = { points: Vec[]; end: number };
const FADE = 2000, TRAIL = 270;

export class PointerEffects {
  readonly select = document.createElement("select");
  private canvas = document.createElement("canvas");
  private mode: Mode = "pan";
  private cursor: Vec | null = null;
  private marks: Mark[] = [];
  private trail: (Vec & { at: number })[] = [];
  private frame = 0;

  constructor() {
    this.canvas.id = "present-effects";
    this.canvas.setAttribute("aria-hidden", "true");
    this.select.setAttribute("aria-label", "Presentation pointer");
    this.select.className = "present-mode";
    for (const [key, name] of Object.entries(modes)) this.select.add(new Option(name, key));
    this.select.onchange = () => this.set(this.select.value as Mode);
    window.addEventListener("resize", () => this.clear());
    window.addEventListener("blur", () => this.clear());
  }

  set(mode: Mode): void {
    this.clear();
    this.mode = mode;
    this.select.value = mode;
    document.documentElement.dataset.pointer = mode;
  }

  stop(): void {
    this.set("pan");
    delete document.documentElement.dataset.pointer;
  }

  clear(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.cursor = null;
    this.trail = [];
    this.marks = [];
    if (this.canvas.isConnected) {
      this.canvas.remove();
      this.canvas.width = 0;
    }
  }

  point(phase: "start" | "move" | "end" | "leave" | "cancel", x: number, y: number): boolean {
    if (this.mode === "pan" || this.mode === "hidden") return false;
    if (phase === "cancel") {
      this.clear();
      return true;
    }
    const p = { x, y };
    const now = performance.now();
    const last = this.marks.at(-1);
    if (phase === "leave") {
      this.cursor = null;
      if (this.mode === "laser") this.trail = [];
    } else if (phase === "end") {
      if (last && !last.end) last.end = now;
      this.cursor = null;
    } else {
      this.cursor = p;
      if (this.mode === "ink") {
        if (phase === "start") this.marks.push({ points: [p], end: 0 });
        else if (last && !last.end) last.points.push(p);
      } else if (this.mode === "laser") {
        this.trail.push({ ...p, at: now });
      }
    }
    if (!this.frame) this.frame = requestAnimationFrame(this.paint);
    return true;
  }

  private paint = () => {
    this.frame = 0;
    const now = performance.now();
    this.marks = this.marks.filter(m => !m.end || now - m.end < FADE);
    this.trail = this.trail.filter(p => now - p.at < TRAIL);
    if (!this.cursor && !this.marks.length && !this.trail.length) return this.clear();
    const canvas = this.canvas;
    const k = Math.min(window.devicePixelRatio || 1, 2);
    if (!canvas.isConnected) {
      canvas.width = Math.ceil(innerWidth * k);
      canvas.height = Math.ceil(innerHeight * k);
      document.body.append(canvas);
    }
    const ctx = canvas.getContext("2d")!;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    ctx.lineCap = ctx.lineJoin = "round";
    const p = this.cursor;
    if (p && this.mode === "spot") {
      const radius = Math.min(155, Math.min(innerWidth, innerHeight) * 0.32);
      const light = ctx.createRadialGradient(p.x, p.y, radius * .7, p.x, p.y, radius);
      light.addColorStop(0, "rgba(20,14,45,0)");
      light.addColorStop(1, "rgba(20,14,45,.72)");
      ctx.fillStyle = light;
      ctx.fillRect(0, 0, innerWidth, innerHeight);
    }
    for (const m of this.marks) {
      ctx.globalAlpha = m.end ? Math.min(1, (FADE - now + m.end) / 850) : 1;
      ctx.beginPath();
      ctx.moveTo(m.points[0].x, m.points[0].y);
      for (const pt of m.points) ctx.lineTo(pt.x, pt.y);
      ctx.lineWidth = 7;
      ctx.strokeStyle = "#ffffffac";
      ctx.stroke();
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#ee365d";
      ctx.stroke();
    }
    for (let i = 1; i < this.trail.length; i++) {
      const a = this.trail[i - 1], b = this.trail[i];
      ctx.globalAlpha = 1 - (now - a.at) / TRAIL;
      ctx.lineWidth = 4 * ctx.globalAlpha;
      ctx.strokeStyle = "#ff2349";
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    if (p && this.mode !== "spot") {
      ctx.save();
      ctx.beginPath();
      ctx.arc(p.x, p.y, this.mode === "laser" ? 6 : 3, 0, Math.PI * 2);
      ctx.fillStyle = "#ff1648";
      ctx.shadowColor = "#ff1455";
      ctx.shadowBlur = 14 * k;
      ctx.fill();
      ctx.strokeStyle = "white";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }
    if (this.trail.length || this.marks.some(m => m.end)) this.frame = requestAnimationFrame(this.paint);
  };
}
