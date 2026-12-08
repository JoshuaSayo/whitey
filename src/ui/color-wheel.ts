// A color wheel with a brightness slider and a hex box (Preferences > Colors).
// Around the wheel is the hue, from the middle out is how strong the color is.

import { hexToHsv, hsvToHex, normalizeHex, describeColor, type HSV } from "../model/palettes";

export interface ColorWheel {
  el: HTMLElement;
  /** Show another color without telling anyone. */
  set(hex: string): void;
}

/**
 * `onInput` runs while she drags (for a live preview), `onCommit` when she lets
 * go, finishes typing a hex code, or uses the keyboard.
 */
export function colorWheel(initial: string, onInput: (hex: string) => void, onCommit: (hex: string) => void): ColorWheel {
  let hsv: HSV = hexToHsv(initial);
  const el = document.createElement("div");
  el.className = "cw";
  el.innerHTML =
    `<div class="cw-wheel" role="slider" tabindex="0" aria-label="Color wheel: arrows change the color" aria-valuemin="0" aria-valuemax="360">` +
    `<div class="cw-shade"></div><div class="cw-knob"></div></div>` +
    `<div class="cw-side">` +
    `<div class="cw-chip"><span></span></div>` +
    `<label class="cw-field"><span>Brightness</span><input class="cw-bright" type="range" min="0" max="100" step="1" aria-label="Brightness"></label>` +
    `<label class="cw-field"><span>Hex code</span><input class="cw-hex" type="text" maxlength="7" spellcheck="false" autocomplete="off" aria-label="Hex code"></label>` +
    `</div>`;
  const wheel = el.querySelector<HTMLElement>(".cw-wheel")!;
  const shade = el.querySelector<HTMLElement>(".cw-shade")!;
  const knob = el.querySelector<HTMLElement>(".cw-knob")!;
  const chip = el.querySelector<HTMLElement>(".cw-chip span")!;
  const chipBox = el.querySelector<HTMLElement>(".cw-chip")!;
  const bright = el.querySelector<HTMLInputElement>(".cw-bright")!;
  const hexBox = el.querySelector<HTMLInputElement>(".cw-hex")!;

  const paint = (skipHex = false) => {
    const hex = hsvToHex(hsv);
    const a = (hsv.h * Math.PI) / 180;
    // Knob position: hue clockwise from the top, strength from the middle out (percent of the radius).
    knob.style.left = `${50 + Math.sin(a) * hsv.s * 50}%`;
    knob.style.top = `${50 - Math.cos(a) * hsv.s * 50}%`;
    knob.style.background = hex;
    shade.style.opacity = String(1 - hsv.v);
    chip.style.background = hex;
    chipBox.dataset.name = describeColor(hex);
    bright.value = String(Math.round(hsv.v * 100));
    bright.style.setProperty("--full", hsvToHex({ h: hsv.h, s: hsv.s, v: 1 }));
    if (!skipHex) hexBox.value = hex;
    wheel.setAttribute("aria-valuenow", String(Math.round(hsv.h)));
    wheel.setAttribute("aria-valuetext", `${describeColor(hex)}, ${hex}`);
    return hex;
  };

  const fromPointer = (e: PointerEvent) => {
    const r = wheel.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2);
    const dy = e.clientY - (r.top + r.height / 2);
    let h = (Math.atan2(dx, -dy) * 180) / Math.PI;
    if (h < 0) h += 360;
    const s = Math.min(1, Math.hypot(dx, dy) / (r.width / 2));
    // Picking on the wheel at zero brightness would show nothing: bring the light back up.
    hsv = { h, s, v: hsv.v < 0.05 ? 1 : hsv.v };
  };

  let dragging = false;
  wheel.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    dragging = true;
    wheel.setPointerCapture?.(e.pointerId);
    wheel.focus({ preventScroll: true });
    fromPointer(e);
    onInput(paint());
  });
  wheel.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    fromPointer(e);
    onInput(paint());
  });
  const end = () => {
    if (!dragging) return;
    dragging = false;
    onCommit(hsvToHex(hsv));
  };
  wheel.addEventListener("pointerup", end);
  wheel.addEventListener("pointercancel", end);
  wheel.addEventListener("keydown", (e) => {
    const step = e.shiftKey ? 15 : 5;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") hsv = { ...hsv, h: (hsv.h + (e.key === "ArrowRight" ? step : -step) + 360) % 360 };
    else if (e.key === "ArrowUp" || e.key === "ArrowDown") hsv = { ...hsv, s: Math.max(0, Math.min(1, hsv.s + (e.key === "ArrowUp" ? 0.05 : -0.05))) };
    else return;
    e.preventDefault();
    e.stopPropagation();
    onCommit(paint());
  });

  bright.addEventListener("input", () => {
    hsv = { ...hsv, v: Number(bright.value) / 100 };
    onInput(paint());
  });
  bright.addEventListener("change", () => onCommit(hsvToHex(hsv)));

  hexBox.addEventListener("input", () => {
    const h = normalizeHex(hexBox.value);
    hexBox.classList.toggle("bad", !h && hexBox.value.trim().length > 0);
    if (!h || hexBox.value.replace("#", "").length < 6) return;
    hsv = hexToHsv(h);
    onInput(paint(true));
  });
  const commitHex = () => {
    const h = normalizeHex(hexBox.value);
    if (!h) {
      hexBox.classList.remove("bad");
      paint();
      return;
    }
    hsv = hexToHsv(h);
    onCommit(paint());
  };
  hexBox.addEventListener("change", commitHex);
  hexBox.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      commitHex();
    }
  });

  paint();
  return {
    el,
    set(hex: string) {
      const h = normalizeHex(hex);
      if (!h || h === hsvToHex(hsv)) return;
      hsv = hexToHsv(h);
      paint();
    },
  };
}
