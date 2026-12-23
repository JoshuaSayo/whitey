/** How long after a line Android may still swallow a tap. Measured on a phone: up to about 550 ms. */
const RISKY_MS = 1000;
/** A real click follows the finger within a few milliseconds. */
const CLICK_MS = 60;
const TAP_SLOP = 12;
const HOLD_MS = 400;

/**
 * When a line ends with the finger still moving, Android takes it for a fling and uses the
 * next tap to stop it: the button gets the finger's down and up, but no click. This clicks
 * the button for it, and drops the real click if that comes late after all.
 */
export function rescueTaps(stage: HTMLElement): void {
  let lineEnd = -Infinity;
  let line = -1;
  let down: { id: number; button: HTMLButtonElement; x: number; y: number; at: number } | null = null;
  let waiting: { button: HTMLButtonElement; timer: ReturnType<typeof setTimeout> } | null = null;
  let rescued: { button: HTMLButtonElement; until: number } | null = null;
  const buttonOf = (e: Event) => (e.target instanceof Element ? e.target.closest("button") : null);

  window.addEventListener("pointerdown", (e) => {
    down = null;
    if (e.pointerType !== "touch") return;
    if (e.target instanceof Node && stage.contains(e.target)) line = e.pointerId;
    const button = buttonOf(e);
    if (button && performance.now() - lineEnd < RISKY_MS) down = { id: e.pointerId, button, x: e.clientX, y: e.clientY, at: performance.now() };
  }, true);
  window.addEventListener("pointerup", (e) => {
    const now = performance.now();
    if (e.pointerId === line) {
      line = -1;
      lineEnd = now;
    }
    const d = down;
    if (!d || e.pointerId !== d.id) return;
    down = null;
    if (buttonOf(e) !== d.button || now - d.at > HOLD_MS || Math.hypot(e.clientX - d.x, e.clientY - d.y) > TAP_SLOP) return;
    if (waiting) clearTimeout(waiting.timer);
    const timer = setTimeout(() => {
      waiting = null;
      if (!d.button.isConnected || d.button.disabled) return;
      rescued = { button: d.button, until: performance.now() + 500 };
      d.button.click();
    }, CLICK_MS);
    waiting = { button: d.button, timer };
  }, true);
  window.addEventListener("pointercancel", () => (down = null), true);
  window.addEventListener("click", (e) => {
    if (!e.isTrusted) return;
    if (waiting) {
      clearTimeout(waiting.timer);
      waiting = null;
    } else if (rescued && performance.now() < rescued.until && buttonOf(e) === rescued.button) {
      e.stopImmediatePropagation();
      e.preventDefault();
    }
    rescued = null;
  }, true);
}
