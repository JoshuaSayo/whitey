import { clamp, gripPose, makePose, parameters, sides, type Pose, type Values } from "./pose";
import { rig, type V } from "./rig";
import type { Side } from "./hand";

// Session constraints refer to the model's own 3D coordinates. Orbiting, zooming and
// fitting the camera must never move an anchor or add anything to a saved board.
export type Limb = `${Side}Arm` | `${Side}Leg`;
export type Pins = Partial<Record<Limb, { at: V; planted?: boolean }>>;
export const limbNames: Record<Limb, string> = {
  rightArm: "right wrist",
  leftArm: "left wrist",
  rightLeg: "right foot",
  leftLeg: "left foot",
};
const isArm = (limb: Limb) => limb.endsWith("Arm");
export function mirrorLimb(p: Pose, from: Limb): Pose {
  if (p.kind !== "body") return p;
  const side = from.startsWith("right") ? "right" : "left";
  const to = side === "right" ? "left" : "right";
  const joints = { ...p.joints };
  for (const key of Object.keys(joints))
    if (key.startsWith(from) || (isArm(from) && key.startsWith(side + "Hand")))
      joints[to + key.slice(side.length)] = joints[key];
  if (!isArm(from) || !p.hands) return { ...p, joints };
  const hands = { ...p.hands };
  if (hands[side]) hands[to] = hands[side];
  else delete hands[to];
  return { ...p, joints, hands: Object.keys(hands).length ? hands : undefined };
}

function endpoint(p: Pose, limb: Limb) {
  const label = isArm(limb) ? "Wrist" : "Ankle";
  return rig(p, true).handles.find((h) => h.group === limb && h.label === label)!;
}
export function togglePin(p: Pose, pins: Pins, limb: Limb): Pins {
  if (p.kind !== "body") return pins;
  const next = { ...pins };
  if (pins[limb]) delete next[limb];
  else next[limb] = { at: endpoint(p, limb).at };
  return next;
}

// A planted stance keeps the average squat depth. Match thigh and shin rotation
// on both sides and counter-rotate the ankles so both soles lie on the same plane.
export function plantFeet(p: Pose, pins: Pins = {}) {
  if (p.kind !== "body") return { pose: p, pins };
  const joints = { ...p.joints };
  const bend = clamp((joints.rightLegKnee + joints.leftLegKnee) / 2, 4, 125);
  const lift = clamp((joints.rightLegLift + joints.leftLegLift) / 2, Math.max(bend / 2, bend - 45), bend);
  for (const side of sides) {
    const leg = side + "Leg";
    joints[leg + "Spread"] = joints[leg + "Turn"] = 0;
    joints[leg + "Knee"] = bend;
    joints[leg + "Lift"] = lift;
    joints[leg + "Ankle"] = bend - lift;
  }
  const pose = { ...p, joints };
  return {
    pose,
    pins: {
      ...pins,
      leftLeg: { at: endpoint(pose, "leftLeg").at, planted: true },
      rightLeg: { at: endpoint(pose, "rightLeg").at, planted: true },
    },
  };
}

const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const diff = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

// Damped least squares, Jᵀ (J Jᵀ + λI)⁻¹ error. The three rows of the Jacobian
// are wrist/ankle motion along X, Y and Z for one degree of each free angle.
function correction(columns: V[], error: V): V {
  let a = 0.000002,
    b = 0,
    c = 0,
    d = a,
    e = 0,
    f = a;
  for (const [x, y, z] of columns) {
    a += x * x;
    b += x * y;
    c += x * z;
    d += y * y;
    e += y * z;
    f += z * z;
  }
  const u = d * f - e * e,
    v = c * e - b * f,
    w = b * e - c * d;
  const det = a * u + b * v + c * w;
  return [
    dot([u, v, w], error) / det,
    dot([v, a * f - c * c, b * c - a * e], error) / det,
    dot([w, b * c - a * e, a * d - b * b], error) / det,
  ];
}
function solve(p: Pose, limb: Limb, target: V): boolean {
  const at = () => endpoint(p, limb).at;
  const keys = endpoint(p, limb).keys.map((k) => parameters.body.find((j) => j.key === k)!);
  const j = p.joints;
  for (let pass = 0; pass <= 14; pass++) {
    const current = at(),
      error = diff(target, current);
    if (dot(error, error) < 0.000001) return true;
    if (pass === 14) break;
    const columns = keys.map(({ key }) => {
      const value = j[key];
      j[key] = value + 1;
      const column = diff(at(), current);
      j[key] = value;
      return column;
    });
    const step = correction(columns, error);
    keys.forEach(({ key, min, max }, i) => {
      j[key] = clamp(j[key] + clamp(dot(columns[i], step), -15, 15), min, max);
    });
  }
  return false;
}
export function constrain(previous: Pose, candidate: Pose, pins: Pins): { pose: Pose; limit?: string } {
  if (candidate.kind !== "body" || !Object.keys(pins).length) return { pose: candidate };
  const joints = { ...candidate.joints };
  const pose = { ...candidate, joints };
  for (const limb of Object.keys(pins) as Limb[]) {
    const pin = pins[limb]!;
    if (!solve(pose, limb, pin.at))
      return { pose: previous, limit: "Release the " + limbNames[limb] + " to reach farther." };
    if (pin.planted) {
      const { sin, cos, atan2, PI } = Math;
      const lift = (joints[limb + "Lift"] * PI) / 180,
        turn = (joints[limb + "Turn"] * PI) / 180,
        spread = (joints[limb + "Spread"] * PI) / 180;
      const tilt = atan2(-sin(spread) * sin(turn) - cos(spread) * sin(lift) * cos(turn), cos(spread) * cos(lift));
      const angle = joints[limb + "Knee"] + (tilt * 180) / PI;
      if (angle < -37 || angle > 48)
        return { pose: previous, limit: "Unpin the " + limbNames[limb] + " to lift the heel." };
      joints[limb + "Ankle"] = angle;
    }
  }
  return { pose };
}

export function poseWarnings(p: Pose): string[] {
  const j = p.joints,
    warnings: string[] = [];
  if (p.kind === "hand") {
    if (Math.hypot(j.wristBend / 65, j.wristSide / 30, j.wristTwist / 90) > 1.14)
      warnings.push("Strong wrist bend. Try less twist or side tilt.");
  } else {
    if (Math.hypot(j.headTurn / 78, j.headNod / 46, j.headTilt / 35) > 1.2)
      warnings.push("The neck looks strained. Ease the head turn or tilt.");
    if (Math.hypot(j.spineLean / 39, j.spineBend / 60, j.spineTwist / 68) > 1.23)
      warnings.push("Try less torso twist while bending.");
    for (const side of sides) {
      const arm = side + "Arm",
        hand = side + "Hand";
      if (j[arm + "Swing"] > 100 && j[arm + "Lift"] > 100)
        warnings.push("Try lowering the " + side + " shoulder before reaching forward.");
      const linked = p.hands?.[side]?.joints;
      if (
        Math.abs(j[hand + "Bend"] + (linked?.wristBend ?? 0)) > 75 ||
        Math.abs(j[hand + "Twist"] + (linked?.wristTwist ?? 0)) > 120
      )
        warnings.push("Check the bend and twist of the linked " + side + " wrist.");
    }
  }
  return warnings;
}

// A relaxed grip closes from the little finger inwards. Keep both endpoints
// identical to the historical control so a closed fist still reopens cleanly.
export function curlHand(p: Pose, amount: number) {
  const next = gripPose(p, amount);
  if (!p.anatomical) return next;
  const t = clamp(amount / 100, 0, 1);
  const fingers = ["index", "middle", "ring", "little"];
  for (const [index, name] of fingers.entries()) {
    const offset = (index - 1.5) * 0.3 * t * (1 - t);
    for (const [part, range] of [
      ["Base", 71],
      ["Bend", 96],
      ["Tip", 54],
    ] as const)
      next.joints[name + part] = Math.round((t + offset) * range);
  }
  return next;
}

// Only apply these soft limits to deliberate edits. Opening a traced hand or
// changing the light/camera must reproduce its original silhouette exactly.
export function shapeHand(p: Pose, previous?: Pose): Pose {
  if (p.kind !== "hand" || !p.anatomical) return p;
  const joints = { ...p.joints };
  const changed = (key: string) => joints[key] !== previous?.joints[key];
  // A full bend or twist alone is valid. Ease extreme compound rotations
  // that would fold the wrist back through the forearm.
  const swing = Math.hypot(joints.wristBend / 70, joints.wristSide / 30, joints.wristTwist / 85);
  const axes = ["wristBend", "wristSide", "wristTwist"];
  if (swing > 1.25 && axes.some(changed)) for (const key of axes) joints[key] *= 1.25 / swing;
  const fingers = ["index", "middle", "ring", "little"];
  for (const key of fingers) {
    if (!["Base", "Bend", "Tip"].some((part) => changed(key + part))) continue;
    const excess = Math.max(0, joints[key + "Base"] + joints[key + "Bend"] + joints[key + "Tip"] - 228);
    joints[key + "Tip"] -= excess;
  }
  if (!fingers.some((key) => changed(key + "Spread"))) return { ...p, joints };
  // Preserve the center of the finger fan while separating adjacent fingers.
  for (let pass = 0; pass < fingers.length; pass++)
    for (let i = 1; i < fingers.length; i++) {
      const a = fingers[i - 1] + "Spread",
        b = fingers[i] + "Spread";
      if (joints[b] - joints[a] > 2) {
        const mid = (joints[b] + joints[a]) / 2;
        joints[a] = mid - 1;
        joints[b] = mid + 1;
      }
    }
  return { ...p, joints };
}

type Actor = { joints: Values; yaw: number };
export interface Interaction {
  title: string;
  first: Actor;
  second: Actor;
  separation: number;
}
const highFive = {
  yaw: 65,
  joints: {
    spineLean: 4,
    leftArmLift: 18,
    leftArmSwing: 84,
    leftArmElbow: 56,
    leftHandGrip: 0,
    leftHandTwist: -70,
    leftHandBend: 27,
    headNod: 10,
  },
};
export const interactions: Interaction[] = [
  { title: "High five", first: highFive, second: highFive, separation: 0.35 },
  {
    title: "Conversation",
    separation: 0.51,
    first: {
      yaw: 58,
      joints: {
        headTurn: 18,
        rightArmSwing: 12,
        rightArmElbow: 82,
        rightHandGrip: 8,
        rightHandTwist: 51,
        leftArmElbow: 38,
        leftArmSwing: 9,
      },
    },
    second: {
      yaw: 48,
      joints: {
        headTurn: 24,
        headTilt: -7,
        leftArmLift: 17,
        rightArmLift: 25,
        rightArmRoll: -44,
        rightArmElbow: 102,
        rightHandGrip: 32,
      },
    },
  },
];
export function interaction(scene: Interaction) {
  const w = 1 / (1 + scene.separation);
  return [scene.first, scene.second].map(({ joints, yaw }, i) => {
    const base = makePose("body");
    const pose = { ...base, yaw: i ? -yaw : yaw, left: !!i, joints: { ...base.joints, ...joints } };
    return { pose, x: i * (1 - w), y: (1 - w) / 2, w };
  });
}
