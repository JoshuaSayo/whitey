import { penButton, penControls, penNames, pressure, quickNames, type PenControls } from "../model/pen-controls";
import type { PrefsHooks } from "./preferences";

function select<T extends string>(title: string, labels: Record<T, string>, value: T, change: (value: T) => void) {
  const label = document.createElement("label");
  label.textContent = title;
  const input = document.createElement("select");
  input.setAttribute("aria-label", title);
  for (const id of Object.keys(labels) as T[]) input.add(new Option(labels[id], id));
  input.value = value;
  input.onchange = () => change(input.value as T);
  label.append(input);
  return label;
}

function testPad(box: HTMLElement, hooks: PrefsHooks) {
  const canvas = box.querySelector("canvas")!;
  const ctx = canvas.getContext("2d")!;
  const output = box.querySelector("output")!;
  const meter = box.querySelector("meter")!;
  let last: { x: number; y: number; id: number } | null = null;
  const sample = (e: PointerEvent) => {
    if (last && last.id !== e.pointerId) return;
    const key = e.pointerType === "pen" && penButton(e.button, e.buttons);
    const name = key === "side" ? "Side button" : key === "end" ? "Eraser end"
      : e.pointerType === "pen" ? (e.buttons ? "Pen tip" : "Pen hover") : e.pointerType === "touch" ? "Finger" : "Mouse";
    const strength = e.buttons ? pressure(e.pressure, hooks.penControls().feel) : 0;
    meter.value = strength;
    output.textContent = name + " · " + Math.round(e.pressure * 100) + "% pressure";
    if (!last) return;
    const r = canvas.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    ctx.setTransform(canvas.width / r.width, 0, 0, canvas.height / r.height, 0, 0);
    ctx.lineWidth = 1 + strength * 11;
    ctx.lineCap = "round";
    ctx.strokeStyle = key ? "#cd4567" : "#7253d8";
    ctx.beginPath();
    ctx.moveTo(last.x, last.y);
    ctx.lineTo(x, y);
    ctx.stroke();
    last = { x, y, id: e.pointerId };
  };
  canvas.oncontextmenu = e => e.preventDefault();
  canvas.onpointerdown = e => {
    if (last) return;
    e.preventDefault();
    if (e.isTrusted) canvas.setPointerCapture(e.pointerId);
    const r = canvas.getBoundingClientRect();
    last = { x: e.clientX - r.left, y: e.clientY - r.top, id: e.pointerId };
    sample(e);
  };
  canvas.onpointermove = sample;
  canvas.onlostpointercapture = canvas.onpointercancel = canvas.onpointerup = e => {
    if (last?.id === e.pointerId) last = null;
  };
  box.querySelector("button")!.onclick = () => {
    ctx.resetTransform();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    output.textContent = "Try a stroke or a button";
    meter.value = 0;
  };
}

export function penPage(pane: HTMLElement, hooks: PrefsHooks) {
  const prefs = hooks.penControls();
  const save = (change: Partial<PenControls>) => hooks.changePenControls({ ...hooks.penControls(), ...change });
  pane.innerHTML = `
    <h3>Pen and buttons</h3>
    <div class="pref-card pen-test">
      <div><output>Try a stroke or a button</output><button type="button" class="pref-ghost">Clear pad</button></div>
      <canvas width="1200" height="260" aria-label="Try your pen"></canvas>
      <label>Ink strength <meter min="0" max="1" value="0"></meter></label>
      <span class="pref-hint">Draw here to test pressure without marking your board. Whitey uses the buttons your device reports.</span>
    </div>
    <div class="pref-card pen-bindings"></div>
    <p class="pref-hint">With the Pen, circle ink to select it or scratch across it four times to erase. Tap the suggestion to confirm. Keep drawing to leave your mark as ink.</p>
    <h3>QuickMenu</h3>
    <p class="pref-hint">Right-click the board or tap with three fingers. Tap the paw for colors. Slots start at the top and run clockwise.</p>
    <div class="pen-slots"></div>
    <button type="button" class="pref-ghost pen-reset">Reset pen controls</button>`;
  testPad(pane.querySelector<HTMLElement>(".pen-test")!, hooks);
  const bindings = pane.querySelector(".pen-bindings")!;
  bindings.append(
    select("Pressure feel", { soft: "Soft", normal: "Normal", firm: "Firm" }, prefs.feel, feel => save({ feel })),
    select("Pen side button", penNames, prefs.side, side => save({ side })),
    select("Eraser end", penNames, prefs.end, end => save({ end })),
    select("Pen gestures", { off: "Off", stylus: "Stylus only", all: "All pen input" }, prefs.gestures, gestures => save({ gestures })),
  );
  for (const [key, text] of [["hover", "Preview pen size on hover"], ["touchMenu", "Three-finger tap for QuickMenu"]] as const) {
    const label = document.createElement("label");
    label.textContent = text;
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = prefs[key];
    input.onchange = () => save({ [key]: input.checked });
    label.append(input);
    bindings.append(label);
  }
  prefs.slots.forEach((id, i) => pane.querySelector(".pen-slots")!.append(
    select("Slot " + (i + 1), quickNames, id, value => save({
      slots: hooks.penControls().slots.map((old, n) => n === i ? value : old),
    })),
  ));
  pane.querySelector<HTMLButtonElement>(".pen-reset")!.onclick = () => {
    hooks.changePenControls(penControls());
    penPage(pane, hooks);
    pane.scrollTop = 0;
  };
}
