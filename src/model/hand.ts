import type { Joint, Values } from "./pose";
// Shape and articulation are independent. A new gesture should still look like the same hand.
export interface HandSetup {
  joints: Values;
  detail: Values;
}
export type Side = "right" | "left";
export const names = ["Thumb", "Index", "Middle", "Ring", "Little"];
const dimension = (key: string, title: string, min = 75, max = 125, initial = 100): Joint => ({
  key,
  title,
  min,
  max,
  initial,
});
export const handStyles = [
  // Width, height, depth, digit length, finger thickness, wrist, knuckle prominence.
  { name: "Fine", bias: [-0.12, -0.04, -0.16, 0.04, -0.19, -0.16, -0.03] },
  { name: "Long", bias: [-0.09, 0.09, -0.06, 0.2, -0.09, -0.08, 0] },
  { name: "Angular", bias: [-0.02, 0.03, -0.18, 0.08, -0.12, -0.09, 0.24] },
  { name: "Chibi", bias: [0.06, -0.09, 0.12, -0.27, 0.13, -0.07, -0.04] },
  { name: "Soft", bias: [0.09, 0.02, 0.23, -0.1, 0.16, 0.09, -0.08] },
  { name: "Strong", bias: [0.14, 0.03, 0.15, -0.04, 0.12, 0.2, 0.11] },
];
export const shapeGroups = [
  { name: "Mix shapes", controls: handStyles.map(({ name }) => dimension("mix" + name, name, 0, 100, 0)) },
  { name: "Fingers", controls: [dimension("digitLength", "Length"), dimension("digitWidth", "Thickness", 76, 120)] },
  {
    name: "Nails",
    controls: [
      dimension("nailLength", "Length", 25, 155),
      dimension("nailWidth", "Width", 48, 128),
      dimension("squareness", "Square tips", 0, 100, 20),
    ],
  },
  {
    name: "Palm",
    controls: [
      dimension("palmWidth", "Width", 82, 118),
      dimension("palmHeight", "Length"),
      dimension("palmDepth", "Thickness"),
    ],
  },
  { name: "Wrist", controls: [dimension("wristWidth", "Thickness")] },
  ...names.map((name) => ({
    name,
    controls: [dimension(name + "Length", "Length", 70, 130), dimension(name + "Width", "Thickness", 75, 120)],
  })),
];
export const lampControls = [
  dimension("lightX", "Across", -100, 100, -42),
  dimension("lightY", "Height", -100, 100, -64),
  dimension("strength", "Intensity", 0, 165, 100),
];
const flags = ["hideWrist", "showBones", "showVeins", "noNails"].map((k) => dimension(k, k, 0, 1, 0));
const fields = [...shapeGroups.flatMap((g) => g.controls), ...flags, ...lampControls];
export function detailValues(raw?: Values): Values {
  return Object.fromEntries(
    fields.map(({ key, initial, min, max }) => [
      key,
      Number.isFinite(raw?.[key]) ? Math.max(min, Math.min(max, raw![key])) : initial,
    ]),
  );
}
export function dimensions(v: Values) {
  const weights = handStyles.map((s) => v["mix" + s.name]);
  const sum = Math.max(
    100,
    weights.reduce((a, b) => a + b, 0),
  );
  const factor = (i: number) => 1 + handStyles.reduce((a, s, n) => a + (s.bias[i] * weights[n]) / sum, 0);
  const ratio = (key: string) => v[key] / 100;
  const width = factor(0) * ratio("palmWidth");
  return {
    width,
    height: factor(1) * ratio("palmHeight"),
    depth: factor(2) * ratio("palmDepth"),
    wrist: factor(5) * ratio("wristWidth"),
    knuckle: factor(6),
    length: (name: string) => factor(3) * ratio("digitLength") * ratio(name + "Length"),
    thickness: (name: string) => Math.min(width * 1.14, factor(4) * ratio("digitWidth") * ratio(name + "Width")),
  };
}
