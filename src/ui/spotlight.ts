/**
 * Highlights an element on screen with a soft ring, optionally dimming the rest.
 * It never blocks input: the ring and the dimmer ignore the pointer, so she can
 * use the highlighted control (or draw) while it is shown.
 */
export class Spotlight {
  private ring: HTMLDivElement;
  private target: Element | null = null;
  private raf = 0;
  private hideTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(layer: HTMLElement) {
    this.ring = document.createElement("div");
    this.ring.className = "spotlight";
    this.ring.hidden = true;
    layer.append(this.ring);
  }

  show(target: Element | null, opts: { dim?: boolean; pad?: number; autoHideMs?: number; snap?: boolean } = {}): void {
    if (this.hideTimer) clearTimeout(this.hideTimer);
    this.hideTimer = null;
    this.target = target;
    if (!target) {
      this.hide();
      return;
    }
    // Retarget the existing tracker. Consecutive steps must not multiply RAF loops.
    cancelAnimationFrame(this.raf);
    this.ring.style.transition = opts.snap ? "none" : "";
    this.ring.hidden = false;
    this.ring.classList.toggle("dim", !!opts.dim);
    this.ring.dataset.pad = String(opts.pad ?? 6);
    this.track();
    if (opts.autoHideMs) this.hideTimer = setTimeout(() => this.hide(), opts.autoHideMs);
  }

  hide(): void {
    this.target = null;
    this.ring.hidden = true;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  /** Follow the target while it moves (toolbar reflow, window resize). */
  private track = () => {
    if (!this.target) return;
    const r = this.target.getBoundingClientRect();
    const pad = Number(this.ring.dataset.pad);
    Object.assign(this.ring.style, {
      left: `${r.left - pad}px`,
      top: `${r.top - pad}px`,
      width: `${r.width + pad * 2}px`,
      height: `${r.height + pad * 2}px`,
    });
    this.raf = requestAnimationFrame(this.track);
  };
}
