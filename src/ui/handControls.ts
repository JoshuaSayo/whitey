import { handStyles, shapeGroups, lampControls, type Side } from "../model/hand";
import { clamp, makePose, gripAmount, gripPose, attachHand, type Joint, type Pose } from "../model/pose";
import { curlHand } from "../model/posing";
import type { PoseItem } from "../model/types";

interface Panel {
  options: HTMLElement;
  pose: () => Pose;
  set: (next: Pose, rebuild?: boolean) => void;
  pick: (label: string, entries: [string, string][], value: string, choose: (value: string) => void) => void;
  slider: (item: Joint, value: number, unit: string, change: (n: number) => void) => void;
  check: (title: string, value: boolean, change: (on: boolean) => void) => void;
}
function row(options: HTMLElement) {
  const r = document.createElement("div");
  r.className = "camera-angles";
  options.append(r);
  return r;
}
function action(box: HTMLElement, label: string, click: () => void, active?: boolean) {
  const b = document.createElement("button");
  b.textContent = label;
  b.type = "button";
  b.onclick = click;
  if (active !== undefined) b.ariaPressed = String(active);
  box.append(b);
  return b;
}
function note(options: HTMLElement, copy: string) {
  const n = document.createElement("small");
  n.textContent = copy;
  options.append(n);
}
function detailSliders(ui: Panel, controls: Joint[]) {
  for (const j of controls)
    ui.slider(j, ui.pose().detail[j.key], "%", (n) => {
      const p = ui.pose();
      ui.set({ ...p, detail: { ...p.detail, [j.key]: n } });
    });
}
export function gripControl(ui: Panel) {
  const n = gripAmount(ui.pose());
  ui.slider({ key: "grip", title: "Close hand", min: 0, max: 100, initial: 0 }, n, "%", (v) =>
    ui.set(curlHand(ui.pose(), v)),
  );
}
export function handSettings(ui: Panel, selected: string, select: (name: string) => void) {
  const { options, pose, set, pick, check } = ui;
  const group = shapeGroups.find((v) => v.name === selected) ?? shapeGroups[0];
  pick(
    "Hand features",
    shapeGroups.map((v) => [v.name, v.name]),
    group.name,
    select,
  );
  const mix = group === shapeGroups[0];
  const reset = (style?: string) => {
    const p = pose(),
      detail = { ...p.detail };
    for (const c of group.controls) detail[c.key] = c.title === style ? 100 : c.initial;
    if (group.name === "Wrist") detail.hideWrist = 0;
    if (group.name === "Palm") detail.showVeins = 0;
    if (group.name === "Nails") detail.noNails = 0;
    set({ ...p, detail }, true);
  };
  if (mix) {
    const r = row(options);
    for (const s of handStyles) action(r, s.name, () => reset(s.name));
    note(options, "Pick a starting shape or blend several. Whitey balances the mix above 100%.");
  }
  detailSliders(ui, group.controls);
  function toggle(label: string, key: string) {
    check(label, !!pose().detail[key], (on) => {
      const p = pose();
      set({ ...p, detail: { ...p.detail, [key]: +on } });
    });
  }
  if (group.name === "Wrist") toggle("Hide wrist", "hideWrist");
  if (group.name === "Palm") toggle("Show veins on back", "showVeins");
  if (group.name === "Nails") toggle("Hide nails", "noNails");
  action(options, mix ? "Basic hand" : "Reset this part", () => reset());
}
export function lampSettings(ui: Panel) {
  const { options, pose, set } = ui;
  const sphere = document.createElement("div");
  sphere.className = "light-ball";
  sphere.title = "Drag to move the light";
  const dot = document.createElement("i");
  sphere.append(dot);
  options.append(sphere);
  const refresh = () => {
    const { lightX: x, lightY: y } = pose().detail;
    const f = 0.46 / Math.max(1, Math.hypot(x, y) / 100);
    dot.style.left = 50 + f * x + "%";
    dot.style.top = 50 + f * y + "%";
    sphere.style.background =
      "radial-gradient(circle at " +
      dot.style.left +
      " " +
      dot.style.top +
      ", #fff8d9 3%, #edcaaf 28%, #a38ec3 66%, #453961)";
  };
  const move = (e: PointerEvent) => {
    if (!sphere.hasPointerCapture(e.pointerId)) return;
    const rect = sphere.getBoundingClientRect(),
      x = (e.clientX - rect.left) / rect.width - 0.5,
      y = (e.clientY - rect.top) / rect.height - 0.5;
    const scale = 100 / Math.max(0.46, Math.hypot(x, y));
    const p = pose();
    set({
      ...p,
      finish: "clay",
      detail: { ...p.detail, lightX: Math.round(x * scale), lightY: Math.round(y * scale) },
    });
    refresh();
  };
  sphere.onpointerdown = (e) => {
    sphere.setPointerCapture(e.pointerId);
    move(e);
  };
  sphere.onpointermove = move;
  note(options, "Drag the light around the sphere. A side light makes the shape of each joint easier to see.");
  for (const j of lampControls)
    ui.slider(j, pose().detail[j.key], "%", (n) => {
      const p = pose();
      set({ ...p, finish: "clay", detail: { ...p.detail, [j.key]: n } });
      refresh();
    });
  refresh();
  action(options, "Reset lighting", () => {
    const p = pose(),
      detail = { ...p.detail };
    for (const c of lampControls) detail[c.key] = c.initial;
    set({ ...p, detail }, true);
  });
}
export type Target = Side | "both";
export function bodySettings(
  ui: Panel,
  target: Target,
  select: (target: Target) => void,
  edit: () => void,
  existing: PoseItem[],
) {
  const { options, pose, set } = ui;
  const r = row(options);
  for (const side of ["left", "right", "both"] as const)
    action(
      r,
      side === "left" ? "Left hand" : side === "right" ? "Right hand" : "Both",
      () => select(side),
      target === side,
    );
  const active = (["left", "right"] as const).filter((side) => pose().hands?.[side]);
  note(
    options,
    active.length
      ? "Custom hands follow the wrists. Linked to " + active.join(" and ") + "."
      : "Choose a wrist. Pose the fingers up close, then return to the figure.",
  );
  action(options, "Pose fingers up close", edit).className = "hand-zoom";
  const hands = existing.filter((i) => i.pose.kind === "hand");
  if (hands.length)
    ui.pick(
      "Use a hand on this board",
      [
        ["", "Choose a placed hand…"],
        ...hands.map((i, n): [string, string] => [i.id, n + 1 + " · " + (i.pose.left ? "Left" : "Right") + " hand"]),
      ],
      "",
      (id) => {
        const h = hands.find((i) => i.id === id);
        if (h) set(attachHand(pose(), target, h.pose), true);
      },
    );
  action(options, "Restore figure hands", () => set(attachHand(pose(), target), true)).disabled = !active.some(
    (s) => s === target || target === "both",
  );
}
export function zoomHand(body: Pose, target: Target) {
  const side = target === "both" ? "right" : target;
  const initial = body.hands?.[side];
  const p = { ...makePose(), anatomical: body.anatomical, left: side === "left" };
  return initial ? { ...p, ...initial } : gripPose(p, clamp(body.joints[side + "HandGrip"], 0, 100));
}
