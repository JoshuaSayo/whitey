// An editable reference is a small set of angles. Geometry and pixels are derived.
import { detailValues, type HandSetup, type Side } from "./hand";
export type Figure = "hand" | "body";
export type Finish = "clay" | "ink" | "forms" | "gesture";
export type Values = Record<string, number>;
export interface Pose {
  kind: Figure;
  anatomical?: true;
  left: boolean;
  finish: Finish;
  include: boolean;
  opacity: number;
  yaw: number;
  pitch: number;
  zoom: number;
  perspective: number;
  panX: number;
  panY: number;
  joints: Values;
  detail: Values;
  hands?: Partial<Record<Side, HandSetup>>;
}
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const rad = (a: number) => (a * Math.PI) / 180;
export const sides = ["right", "left"] as const;
export const fingers = ["Thumb", "Index", "Middle", "Ring", "Little"];
export interface Joint {
  key: string;
  title: string;
  min: number;
  max: number;
  initial: number;
}
export interface Group {
  id: string;
  title: string;
  controls: Joint[];
}
function groupsFor(kind: Figure) {
  const groups: Group[] = [];
  const group = (id: string, title: string, ...values: [string, string, number, number, number?][]) => {
    groups.push({
      id,
      title,
      controls: values.map(([suffix, title, min, max, initial = 0]) => ({
        key: id + suffix,
        title,
        min,
        max,
        initial,
      })),
    });
  };
  if (kind === "hand") {
    group("wrist", "Wrist", ["Bend", "Bend", -65, 70], ["Side", "Side tilt", -30, 30], ["Twist", "Twist", -85, 85]);
    group(
      "thumb",
      "Thumb",
      ["Spread", "Open out", 5, 79, 46],
      ["Base", "Opposition", -8, 72, 16],
      ["Bend", "Knuckle", 0, 60, 9],
      ["Tip", "Tip", 0, 80, 8],
    );
    for (const [n, name] of fingers.slice(1).entries())
      group(
        name.toLowerCase(),
        name,
        ["Spread", "Spread", -22, 22, [7, 1, -4, -12][n]],
        ["Base", "Knuckle", -14, 85, 4 + n * 2],
        ["Bend", "Middle joint", 0, 105, 8 + n * 3],
        ["Tip", "Tip", 0, 75, 4 + n],
      );
  } else {
    group("spine", "Torso", ["Lean", "Lean", -39, 39], ["Bend", "Bend", -32, 62], ["Twist", "Turn", -68, 68]);
    group("head", "Head", ["Turn", "Turn", -78, 78], ["Nod", "Nod", -42, 48], ["Tilt", "Tilt", -35, 35]);
    for (const side of sides) {
      const word = side === "left" ? "Left" : "Right";
      group(
        side + "Arm",
        word + " arm",
        ["Lift", "Raise sideways", -22, 178, 12],
        ["Swing", "Reach forward", -58, 170, 0],
        ["Roll", "Rotate", -88, 88, 0],
        ["Elbow", "Elbow", 0, 146, 10],
      );
      group(
        side + "Hand",
        word + " hand",
        ["Twist", "Twist", -105, 105, 0],
        ["Bend", "Wrist bend", -60, 67],
        ["Grip", "Grip", 0, 100, 20],
      );
      group(
        side + "Leg",
        word + " leg",
        ["Spread", "Step out", -20, 83, 5],
        ["Lift", "Lift thigh", -42, 127, 3],
        ["Turn", "Turn", -47, 65, 10],
        ["Knee", "Knee", 0, 147, 6],
        ["Ankle", "Ankle", -37, 48],
      );
    }
    group(
      "size",
      "Proportions",
      ["Head", "Head size", 78, 148, 100],
      ["Shoulders", "Shoulder width", 75, 135, 100],
      ["Hips", "Hip width", 75, 134, 100],
      ["Arms", "Arm length", 76, 125, 100],
      ["Legs", "Leg length", 72, 132, 100],
    );
  }
  return groups;
}
export const controls = { hand: groupsFor("hand"), body: groupsFor("body") };
export const parameters = {
  hand: controls.hand.flatMap((g) => g.controls),
  body: controls.body.flatMap((g) => g.controls),
};
function curl(values: number[], spread: number[] = [4, 0, -4, -8]): Values {
  const o: Values = {};
  fingers.slice(1).forEach((name, i) => {
    const key = name.toLowerCase(),
      t = values[i];
    o[key + "Base"] = Math.round(t * 71);
    o[key + "Bend"] = Math.round(t * 96);
    o[key + "Tip"] = Math.round(t * 54);
    o[key + "Spread"] = spread[i];
  });
  return o;
}
type Preset = { title: string; joints: Values; angle?: number; pitch?: number; perspective?: number };
export const presets: Record<Figure, Preset[]> = {
  hand: [
    { title: "Open palm", joints: curl([0.06, 0.08, 0.11, 0.15], [11, 2, -6, -15]), angle: -16, pitch: -6 },
    { title: "Relaxed", joints: { ...curl([0.24, 0.36, 0.48, 0.58]), thumbSpread: 33, wristSide: -9 }, angle: -48 },
    {
      title: "Peace",
      joints: {
        ...curl([0.02, 0.04, 0.96, 1], [18, -13, 0, 0]),
        thumbBase: 54,
        thumbSpread: 16,
        thumbBend: 51,
        thumbTip: 39,
      },
      angle: -12,
    },
    {
      title: "Point",
      joints: {
        ...curl([0, 0.95, 0.98, 1]),
        thumbBase: 44,
        thumbSpread: 18,
        thumbBend: 42,
        thumbTip: 29,
        wristSide: 12,
      },
      angle: 25,
    },
    {
      title: "Fist",
      joints: { ...curl([1, 1, 1, 1], [1, 0, 0, -2]), thumbBase: 54, thumbSpread: 13, thumbBend: 35, thumbTip: 40 },
      angle: -25,
      pitch: -15,
    },
    {
      title: "Reach",
      joints: { ...curl([0.21, 0.12, 0.24, 0.42], [16, 5, -6, -19]), wristBend: 24, thumbSpread: 65 },
      angle: -53,
      pitch: 28,
    },
  ],
  body: [
    {
      title: "Standing",
      joints: { spineLean: 3, headTilt: -7, leftArmLift: 17, rightArmElbow: 18, leftLegSpread: 9 },
      angle: -16,
    },
    {
      title: "Wave",
      joints: {
        rightArmLift: 102,
        rightArmSwing: 22,
        rightArmRoll: 73,
        rightArmElbow: 54,
        rightHandGrip: 0,
        headTilt: -11,
        spineLean: -5,
        leftLegSpread: 13,
      },
      angle: 8,
    },
    {
      title: "Walking",
      joints: {
        leftLegLift: 33,
        leftLegKnee: 21,
        rightLegLift: -18,
        rightLegKnee: 21,
        leftArmSwing: -23,
        rightArmSwing: 22,
        rightArmElbow: 23,
        spineTwist: -10,
      },
      angle: -53,
    },
    {
      title: "Running",
      joints: {
        spineBend: -21,
        leftLegLift: 72,
        leftLegKnee: 76,
        rightLegLift: -27,
        rightLegKnee: 70,
        rightArmSwing: 35,
        rightArmElbow: 77,
        leftArmSwing: -55,
        leftArmElbow: 58,
        rightHandGrip: 90,
        leftHandGrip: 88,
        headNod: 12,
      },
      angle: 61,
    },
    {
      title: "Seated",
      joints: {
        leftLegLift: 90,
        rightLegLift: 86,
        leftLegKnee: 94,
        rightLegKnee: 90,
        leftArmSwing: 14,
        rightArmSwing: 16,
        leftArmElbow: 52,
        rightArmElbow: 48,
        headNod: -9,
      },
      angle: -38,
      pitch: -9,
    },
    {
      title: "Stretch",
      joints: {
        rightArmLift: 162,
        leftArmLift: 166,
        spineLean: 15,
        headTilt: 8,
        leftLegSpread: 11,
        rightLegSpread: 16,
      },
      angle: 12,
    },
    {
      title: "Sitting at a desk",
      angle: -45,
      pitch: -10,
      joints: {
        spineBend: -11,
        headNod: -18,
        headTurn: 6,
        leftLegLift: 91,
        rightLegLift: 87,
        leftLegKnee: 96,
        rightLegKnee: 93,
        leftLegAnkle: 5,
        rightLegAnkle: 6,
        leftArmLift: 6,
        rightArmLift: 9,
        leftArmSwing: 22,
        rightArmSwing: 24,
        leftArmRoll: -20,
        rightArmRoll: -19,
        leftArmElbow: 84,
        rightArmElbow: 87,
        leftHandTwist: -43,
        rightHandTwist: -49,
        leftHandGrip: 8,
        rightHandGrip: 9,
      },
    },
    {
      title: "Holding a phone",
      angle: -30,
      pitch: -7,
      joints: {
        headNod: -24,
        headTurn: -14,
        spineBend: -5,
        rightArmLift: 6,
        rightArmSwing: 23,
        rightArmRoll: -34,
        rightArmElbow: 116,
        rightHandTwist: 60,
        rightHandBend: 17,
        rightHandGrip: 45,
        leftArmLift: 10,
        leftArmSwing: -4,
        leftArmElbow: 18,
      },
    },
    {
      title: "Crossed arms",
      angle: -16,
      pitch: -6,
      joints: {
        spineLean: -2,
        headTilt: 7,
        rightArmLift: -9,
        leftArmLift: -11,
        rightArmSwing: 46,
        leftArmSwing: 31,
        rightArmRoll: -84,
        leftArmRoll: -80,
        rightArmElbow: 95,
        leftArmElbow: 91,
        rightHandTwist: 29,
        leftHandTwist: 37,
        rightHandBend: -9,
        leftHandBend: -14,
      },
    },
    {
      title: "Kneeling",
      angle: -52,
      pitch: -8,
      joints: {
        spineBend: -10,
        headNod: -6,
        rightLegLift: 92,
        rightLegKnee: 93,
        rightLegAnkle: 1,
        leftLegLift: 12,
        leftLegKnee: 106,
        leftLegAnkle: 20,
        leftLegTurn: 0,
        leftLegSpread: 3,
        rightArmSwing: 32,
        rightArmElbow: 66,
        rightArmLift: 8,
        leftArmSwing: -11,
        leftArmElbow: 16,
      },
    },
    {
      title: "Reach toward camera",
      angle: -10,
      pitch: 4,
      perspective: 92,
      joints: {
        spineTwist: 18,
        spineBend: -9,
        headTurn: -15,
        rightArmLift: 12,
        rightArmSwing: 83,
        rightArmElbow: 7,
        rightHandTwist: 46,
        rightHandBend: 45,
        rightHandGrip: 0,
        leftArmSwing: -27,
        leftLegLift: -12,
        leftLegSpread: 12,
        rightLegLift: 25,
        rightLegKnee: 23,
      },
    },
    {
      title: "Surprised",
      angle: 9,
      joints: {
        spineBend: 8,
        headNod: 5,
        headTilt: -6,
        rightArmLift: 36,
        leftArmLift: 29,
        rightArmSwing: 37,
        leftArmSwing: 42,
        rightArmRoll: 14,
        leftArmRoll: 12,
        rightArmElbow: 120,
        leftArmElbow: 125,
        rightHandGrip: 0,
        leftHandGrip: 0,
        rightHandTwist: -41,
        leftHandTwist: -36,
        leftLegSpread: 11,
      },
    },
    {
      title: "Shy",
      angle: -21,
      pitch: -5,
      joints: {
        spineBend: -8,
        spineLean: 5,
        headNod: -21,
        headTurn: 20,
        headTilt: 14,
        rightArmLift: -5,
        leftArmLift: -7,
        rightArmSwing: 10,
        leftArmSwing: 8,
        rightArmElbow: 33,
        leftArmElbow: 30,
        rightArmRoll: -55,
        leftArmRoll: -57,
        rightHandGrip: 27,
        leftHandGrip: 42,
        leftLegSpread: -4,
        leftLegKnee: 17,
      },
    },
  ],
};
export function makePose(kind: Figure = "hand", index = 0): Pose {
  const p = presets[kind][index] ?? presets[kind][0];
  return {
    kind,
    anatomical: true,
    finish: "clay",
    left: false,
    include: false,
    opacity: 100,
    yaw: p.angle ?? 0,
    pitch: p.pitch ?? 0,
    zoom: 100,
    panX: 0,
    panY: 0,
    perspective: p.perspective ?? 38,
    detail: detailValues(),
    joints: Object.fromEntries(parameters[kind].map((j) => [j.key, p.joints[j.key] ?? j.initial])),
  };
}
export function readPose(raw: any): Pose | undefined {
  if (raw?.kind !== "hand" && raw?.kind !== "body") return;
  const p = makePose(raw.kind);
  if (["clay", "ink", "forms", "gesture"].includes(raw.finish)) p.finish = raw.finish;
  p.detail = detailValues(raw.detail);
  if (p.kind === "body") {
    for (const side of sides) {
      const setup = raw.hands?.[side];
      if (!setup?.joints) continue;
      const hand = readPose({ kind: "hand", joints: setup.joints, detail: setup.detail })!;
      p.hands = { ...p.hands, [side]: { joints: hand.joints, detail: hand.detail } };
    }
  }
  if (raw.anatomical !== true) delete p.anatomical;
  p.left = raw.left === true;
  p.include = raw.include === true;
  const limits = {
    opacity: [5, 100],
    yaw: [-180, 180],
    pitch: [-89, 89],
    zoom: [30, 350],
    panX: [-100, 100],
    panY: [-100, 100],
    perspective: [0, 100],
  };
  for (const k of Object.keys(limits) as (keyof typeof limits)[])
    if (Number.isFinite(raw[k])) p[k] = clamp(raw[k], limits[k][0], limits[k][1]);
  for (const j of parameters[p.kind])
    if (Number.isFinite(raw.joints?.[j.key])) p.joints[j.key] = clamp(raw.joints[j.key], j.min, j.max);
  return p;
}
export const poseName = (p: Pose) => (p.kind === "body" ? "Full body" : p.left ? "Left hand" : "Right hand");

/** Interpolate a relaxed grip. The resulting joints can then be posed independently. */
export function gripPose(p: Pose, n: number): Pose {
  const from = makePose("hand"),
    to = makePose("hand", 4),
    joints = { ...p.joints };
  for (const k of Object.keys(joints)) {
    if (k.startsWith("wrist")) continue;
    const a = k.endsWith("Spread") || k.startsWith("thumb") ? from.joints[k] : 0;
    joints[k] = Math.round(a + ((to.joints[k] - a) * clamp(n, 0, 100)) / 100);
  }
  return { ...p, joints };
}
export function gripAmount(p: Pose) {
  const mean = (v: Values) => fingers.slice(1).reduce((s, name) => s + v[name.toLowerCase() + "Bend"], 0) / 4;
  return Math.round(clamp((mean(p.joints) / 96) * 100, 0, 100));
}
export function attachHand(body: Pose, side: Side | "both", hand?: Pose): Pose {
  if (body.kind !== "body" || (hand && hand.kind !== "hand")) return body;
  const hands = { ...body.hands };
  for (const k of sides) {
    if (k !== side && side !== "both") continue;
    if (hand) hands[k] = { joints: hand.joints, detail: hand.detail };
    else delete hands[k];
  }
  return { ...body, hands: Object.keys(hands).length ? hands : undefined };
}
