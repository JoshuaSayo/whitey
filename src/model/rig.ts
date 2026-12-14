import { dimensions, type HandSetup } from "./hand";
import { gripPose, makePose, type Values } from "./pose";
import { limb, mountHand, poseHand, torso } from "./anatomy";
import { basis, bodyAsset, deform, handAsset, type Skin, type Transforms } from "./skin";
import { clamp, fingers, parameters, rad, sides, type Pose } from "./pose";

export type V = [number, number, number];
export const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
export const mix = (a: V, b: V, t: number) => add(mul(a, 1 - t), mul(b, t));
export interface Axes {
  o: V;
  x: V;
  y: V;
  z: V;
}
export const origin: Axes = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
export const point = (f: Axes, x = 0, y = 0, z = 0) => add(f.o, add(mul(f.x, x), add(mul(f.y, y), mul(f.z, z))));
function at(f: Axes, x: number, y: number, z = 0): Axes {
  return { ...f, o: point(f, x, y, z) };
}
function scale(f: Axes, k: number): Axes {
  return { o: f.o, x: mul(f.x, k), y: mul(f.y, k), z: mul(f.z, k) };
}
function turn(f: Axes, a: "x" | "y" | "z", b: "x" | "y" | "z", deg: number) {
  const c = Math.cos(rad(deg)),
    s = Math.sin(rad(deg));
  return { ...f, [a]: add(mul(f[a], c), mul(f[b], s)), [b]: add(mul(f[b], c), mul(f[a], -s)) };
}
const rx = (f: Axes, a: number) => turn(f, "y", "z", a);
const ry = (f: Axes, a: number) => turn(f, "z", "x", a);
const rz = (f: Axes, a: number) => turn(f, "x", "y", a);
// Longitudinal contours. Each ring has a height, two radii and an optional forward and lateral offset.
export type Ring = [number, number, number, number?, number?];
export type Part = { frame: Axes; rings: Ring[]; tone: number; group: string };
export interface Handle {
  at: V;
  group: string;
  keys: string[];
  label: string;
}
export interface Rig {
  skin?: Skin;
  head?: Axes;
  parts: Part[];
  handles: Handle[];
  bones: [V, V][];
  guides: V[][];
}
export function rig(p: Pose, solving = false): Rig {
  const parts: Part[] = [],
    handles: Handle[] = [],
    bones: [V, V][] = [],
    guides: V[][] = [];
  const model: Rig = { parts, handles, bones, guides };
  let transforms: Transforms = {};
  const j = p.joints;
  let group = "wrist";
  function loft(frame: Axes, rings: Ring[], tone = 0) {
    if (!solving && !p.anatomical) parts.push({ frame, rings, tone, group });
  }
  function oval(frame: Axes, x: number, y: number, z: number, tone = 0) {
    if (solving || p.anatomical) return;
    const rings: Ring[] = [];
    for (let i = 0; i <= 12; i++) {
      const a = (i * Math.PI) / 12;
      rings.push([-Math.cos(a) * y, x * Math.sin(a), z * Math.sin(a)]);
    }
    loft(frame, rings, tone);
  }
  const mark = (f: Axes, label: string, ...keys: string[]) => handles.push({ at: f.o, group, keys, label });
  const bone = (a: Axes, b: Axes) => bones.push([a.o, b.o]);
  function segment(f: Axes, h: number, a: number, b: number, deep = 1) {
    loft(f, [
      [-a * 0.86, 0, 0],
      [-a * 0.64, a * 0.67, a * 0.67 * deep],
      [0, a, a * deep],
      [h * 0.25, a * 0.98, a * deep],
      [h * 0.7, b * 0.97, b * deep],
      [h, b, b * deep],
      [h + b * 0.55, b * 0.74, b * 0.72 * deep],
      [h + b * 0.88, 0, 0],
    ]);
    const end = at(f, 0, h);
    bone(f, end);
    return end;
  }
  const root = { ...origin, x: mul(origin.x, p.left ? -1 : 1) };
  function nail(f: Axes, length: number, width: number, thickness: number, v: Values) {
    if (solving || v.noNails) return;
    const square = v.squareness / 100,
      l = (length * v.nailLength) / 100,
      b = (width * v.nailWidth) / 100;
    const rings: Ring[] = [];
    for (let i = 0; i <= 14; i++) {
      const a = (i * Math.PI) / 14,
        y = -Math.cos(a),
        curve = Math.sin(a) ** (1 - 0.78 * square);
      rings.push([y * l, b * curve, thickness * curve]);
    }
    loft(f, rings, 2);
  }
  function palm(frame: Axes, grip?: number, custom?: HandSetup) {
    const single = grip === undefined,
      posed = single || !!custom;
    if (solving && !single) return;
    const j = custom?.joints ?? p.joints;
    const v = custom?.detail ?? p.detail,
      shape = dimensions(v);
    const palmFrame = custom ? rx(rz(ry(frame, j.wristTwist), j.wristSide), j.wristBend) : frame;
    if (p.anatomical) {
      const joints = posed ? j : gripPose(makePose(), grip!).joints;
      const skin = poseHand(palmFrame, joints, v, single ? model : undefined);
      if (single) transforms = skin;
      else mountHand(transforms, group === "leftHand" ? "left" : "right", skin);
      return;
    }
    const w = {
      ...palmFrame,
      x: mul(palmFrame.x, shape.width),
      y: mul(palmFrame.y, shape.height),
      z: mul(palmFrame.z, shape.depth),
    };
    const digit = (a: Axes) => ({ ...palmFrame, o: a.o });
    loft(w, [
      [-0.15, 0, 0],
      [0, 0.35, 0.238],
      [0.28, 0.51, 0.268],
      [0.68, 0.59, 0.253],
      [1.09, 0.622, 0.21],
      [1.26, 0.53, 0.16],
      [1.34, 0.3, 0.09],
      [1.39, 0, 0],
    ]);
    oval(rz(at(w, 0.27, 0.54, 0.178), -17), 0.259, 0.479, 0.167, 1);
    oval(rz(at(w, -0.34, 0.62, 0.134), 12), 0.182, 0.466, 0.123);
    if (v.showVeins && !solving) {
      // Low relief on the dorsal surface, occluded naturally when the palm faces us.
      for (const sign of [-1, 1])
        loft(
          w,
          [
            [0.05, 0, 0, -0.208, 0],
            [0.3, 0.024, 0.022, -0.258, 0.05 * sign],
            [0.59, 0.025, 0.022, -0.254, 0.03 * sign],
            [0.8, 0.022, 0.022, -0.231, 0.16 * sign],
            [1.12, 0, 0, -0.15, 0.38 * sign],
          ],
          3,
        );
    }
    const base = at(w, 0, 1.19);
    bone(w, base);
    if (single) {
      mark(base, "Palm", "wristSide", "wristBend", "wristTwist");
      guides.push([
        point(w, -0.36),
        point(w, -0.61, 1.13),
        point(w, -0.14, 1.34),
        point(w, 0.55, 1.26),
        point(w, 0.35),
        point(w, -0.36),
      ]);
    }
    for (let i = 0; i < 4; i++) {
      const id = fingers[i + 1].toLowerCase();
      if (single) group = id;
      const length = [1.13, 1.255, 1.165, 0.91][i] * shape.length(fingers[i + 1]),
        r = [0.151, 0.158, 0.146, 0.119][i] * shape.thickness(fingers[i + 1]);
      const a = at(w, [0.45, 0.14, -0.174, -0.45][i], [1.216, 1.275, 1.239, 1.117][i], i === 0 ? 0.028 : 0);
      const spread = posed ? j[id + "Spread"] : [7, 1, -4, -10][i] * (1 - grip! / 100);
      const angles = posed ? [j[id + "Base"], j[id + "Bend"], j[id + "Tip"]] : [grip! * 0.74, grip! * 0.98, grip! * 0.65];
      let f = rz(digit(a), -spread);
      bone(base, a);
      for (let n = 0; n < 3; n++) {
        f = rx(f, angles[n]);
        const h = length * [0.45, 0.31, 0.24][n];
        if (n === 2) {
          nail(at(f, 0, h * 0.59, -r * 0.72), h * 0.285, r * 0.49, r * 0.13, v);
        }
        const jointRadius = n > 0 ? 1 + (shape.knuckle - 1) * 0.56 : 1;
        f = segment(f, h, r * jointRadius * (1 - n * 0.09), r * (0.9 - n * 0.055), 0.94);
        if (single && n === 0) mark(f, fingers[i + 1] + " knuckle", id + "Spread", id + "Base");
        if (single && n === 2) mark(f, fingers[i + 1] + " tip", id + "Spread", id + "Bend", id + "Base", id + "Tip");
      }
    }
    if (single) group = "thumb";
    const start = at(w, 0.32, 0.35, 0.08);
    const len = shape.length("Thumb"),
      thick = shape.thickness("Thumb");
    let t = rx(rz(digit(start), -(posed ? j.thumbSpread : 44 - grip! * 0.3)), posed ? j.thumbBase : 18 + grip! * 0.33);
    bone(w, start);
    t = segment(t, 0.54 * len, 0.225 * thick, 0.177 * thick, 0.94);
    if (single) mark(t, "Thumb base", "thumbSpread", "thumbBase");
    t = segment(rx(ry(t, -57), posed ? j.thumbBend : grip! * 0.46), 0.423 * len, 0.173 * thick, 0.147 * thick);
    t = rx(t, posed ? j.thumbTip : grip! * 0.44);
    nail(at(t, 0, 0.219 * len, -0.134 * thick), 0.105 * len, 0.085 * thick, 0.024 * thick, v);
    t = segment(t, 0.36 * len, 0.148 * thick, 0.139 * thick);
    if (single) mark(t, "Thumb tip", "thumbSpread", "thumbBend", "thumbBase", "thumbTip");
  }
  if (p.kind === "hand") {
    const fore = { ...root, y: mul(root.y, -1) };
    const width = dimensions(p.detail).wrist;
    if (!p.detail.hideWrist) {
      loft(
        { ...fore, x: mul(fore.x, width), z: mul(fore.z, width) },
        [
          [-0.81, 0, 0],
          [-0.8, 0.418, 0.278],
          [-0.44, 0.35, 0.225],
          [-0.08, 0.36, 0.225],
          [0.025, 0.34, 0.21],
          [0.08, 0, 0],
        ],
        1,
      );
      bone(at(fore, 0, -0.8), fore);
      oval(fore, 0.346 * width, 0.214, 0.22 * width, 3);
    }
    const palmFrame = rx(rz(ry(fore, j.wristTwist), j.wristSide), j.wristBend);
    palm(palmFrame);
    if (p.anatomical && !solving) {
      transforms.palm = basis(palmFrame);
      transforms.fore = basis(fore);
    }
  } else {
    const sw = j.sizeShoulders / 100,
      hw = j.sizeHips / 100,
      arm = j.sizeArms / 100,
      leg = j.sizeLegs / 100;
    group = "spine";
    const spine = ry(rx(rz(root, j.spineLean), j.spineBend), j.spineTwist);
    loft(root, [
      [-0.48, 0, 0],
      [-0.365, 0.5 * hw, 0.322],
      [-0.19, 0.674 * hw, 0.421],
      [0.02, 0.706 * hw, 0.411],
      [0.255, 0.565 * hw, 0.34],
      [0.4, 0.29 * hw, 0.259],
      [0.48, 0, 0],
    ]);
    oval(at(spine, 0, -0.56), 0.462, 0.53, 0.337, 3);
    loft(spine, [
      [-1.99, 0, 0],
      [-1.866, 0.51 * sw, 0.27],
      [-1.69, 0.835 * sw, 0.395],
      [-1.42, 0.84 * sw, 0.487, 0.042],
      [-1.15, 0.724 * sw, 0.446, 0.038],
      [-0.85, 0.59, 0.388],
      [-0.69, 0.41, 0.326],
      [-0.57, 0, 0],
    ]);
    const collar = at(spine, 0, -1.8);
    bone(root, collar);
    mark(collar, "Chest", "spineLean", "spineBend");
    guides.push(
      [point(spine, -0.88 * sw, -1.71), point(spine, 0.88 * sw, -1.71)],
      [point(root, -0.45 * hw, 0.105), point(root, 0.45 * hw, 0.105)],
    );
    const neck = at(spine, 0, -1.925);
    oval(neck, 0.229, 0.43, 0.23, 3);
    group = "head";
    const axis = ry(rz(rx(at(neck, 0, -0.15), j.headNod), j.headTilt), j.headTurn);
    const head = at(scale(axis, j.sizeHead / 100), 0, -0.47, 0.071);
    if (p.anatomical) {
      model.head = head;
      if (!solving) transforms = torso(root, spine, head, sw, hw);
    }
    loft(head, [
      [-0.565, 0, 0],
      [-0.524, 0.215, 0.259, -0.01],
      [-0.436, 0.338, 0.376, -0.019],
      [-0.29, 0.405, 0.443, -0.029],
      [-0.1, 0.422, 0.478, -0.036],
      [0.06, 0.402, 0.463, -0.01],
      [0.22, 0.352, 0.393, 0.047],
      [0.38, 0.273, 0.302, 0.111],
      [0.512, 0.15, 0.184, 0.21],
      [0.55, 0, 0, 0.233],
    ]);
    // A simple nose, ears and face construction arcs make the head direction readable.
    loft(
      head,
      [
        [0.015, 0, 0, 0.426],
        [0.164, 0.059, 0.067, 0.455],
        [0.211, 0.07, 0.075, 0.458],
        [0.244, 0, 0, 0.412],
      ],
      1,
    );
    for (const sign of [-1, 1]) oval(at(head, 0.388 * sign, 0.103, -0.023), 0.068, 0.132, 0.086, 1);
    guides.push(
      Array.from({ length: 25 }, (_, i) =>
        point(head, 0.406 * Math.sin((i - 12) * 0.124), 0.053, 0.465 * Math.cos((i - 12) * 0.124) - 0.012),
      ),
      [
        [0, -0.548, 0.1],
        [0, -0.436, 0.36],
        [0, -0.2, 0.427],
        [0, 0.05, 0.466],
        [0, 0.22, 0.457],
        [0, 0.51, 0.392],
      ].map(([x, y, z]) => point(head, x, y, z)),
    );
    bone(collar, head);
    mark(head, "Head", "headTilt", "headNod", "headTurn");
    for (const side of sides) {
      const s = side === "right" ? -1 : 1,
        a = side + "Arm",
        b = side + "Leg",
        h = side + "Hand";
      group = a;
      // The shoulder blade lifts with the upper arm when reaching overhead.
      const lift = p.anatomical ? clamp((Math.max(j[a + "Lift"], j[a + "Swing"]) - 55) / 115, 0, 1) : 0;
      const shoulder = at(spine, s * (0.855 - lift * 0.12) * sw, -1.676 - lift * 0.24);
      const upper = ry(rx(rz(shoulder, -s * j[a + "Lift"]), j[a + "Swing"]), s * j[a + "Roll"]);
      oval(upper, 0.272, 0.285, 0.287, 1);
      bone(collar, shoulder);
      loft(upper, [
        [0, 0, 0],
        [0.1, 0.239, 0.241],
        [0.365 * arm, 0.243, 0.25],
        [0.68 * arm, 0.201, 0.225, 0.016],
        [1.05 * arm, 0.14, 0.158],
        [1.2 * arm, 0, 0],
      ]);
      const elbow = at(upper, 0, 1.154 * arm);
      oval(elbow, 0.163, 0.173, 0.166, 3);
      bone(shoulder, elbow);
      mark(elbow, "Elbow", a + "Lift", a + "Swing");
      const fore = rx(elbow, j[a + "Elbow"]);
      loft(fore, [
        [0, 0, 0],
        [0.11, 0.162, 0.171],
        [0.29 * arm, 0.192, 0.183],
        [0.6 * arm, 0.142, 0.14],
        [1.01 * arm, 0.107, 0.1],
        [1.09 * arm, 0, 0],
      ]);
      const wrist = at(fore, 0, 1.064 * arm);
      if (p.anatomical && !solving) limb(transforms, side, true, upper, fore, wrist);
      bone(elbow, wrist);
      mark(wrist, "Wrist", a + "Elbow", a + "Lift", a + "Roll", a + "Swing");
      group = h;
      oval(wrist, 0.114, 0.12, 0.113, 3);
      const hand = rx(ry(wrist, s * (j[h + "Twist"] - 52)), j[h + "Bend"]);
      const oriented = { ...hand, x: mul(hand.x, s) };
      palm(scale(oriented, 0.327), j[h + "Grip"], p.hands?.[side]);
      mark(at(oriented, 0.08, 0.65, 0.06), "Hand", h + "Bend", h + "Twist");
      group = b;
      const hip = at(root, 0.419 * s * hw, 0.12);
      bone(root, hip);
      const thigh = ry(rx(rz(hip, -s * j[b + "Spread"]), j[b + "Lift"]), s * j[b + "Turn"]);
      oval(hip, 0.302, 0.318, 0.305, 3);
      loft(thigh, [
        [0, 0, 0],
        [0.125, 0.329, 0.35],
        [0.32 * leg, 0.356, 0.397],
        [0.79 * leg, 0.311, 0.34, 0.032],
        [1.25 * leg, 0.25, 0.264],
        [1.63 * leg, 0.193, 0.213],
        [1.715 * leg, 0, 0],
      ]);
      const knee = at(thigh, 0, 1.71 * leg);
      bone(hip, knee);
      oval(knee, 0.214, 0.231, 0.227, 3);
      mark(knee, "Knee", b + "Spread", b + "Lift");
      const shin = rx(knee, -j[b + "Knee"]);
      loft(shin, [
        [0, 0, 0],
        [0.13, 0.203, 0.212],
        [0.446 * leg, 0.245, 0.278, -0.064],
        [0.76 * leg, 0.22, 0.233, -0.059],
        [1.3 * leg, 0.127, 0.149, -0.017],
        [1.616 * leg, 0.117, 0.127],
        [1.66 * leg, 0, 0],
      ]);
      const ankle = at(shin, 0, 1.669 * leg);
      oval(ankle, 0.141, 0.16, 0.147, 3);
      bone(knee, ankle);
      const foot = rx(ankle, j[b + "Ankle"]);
      if (p.anatomical && !solving) limb(transforms, side, false, thigh, shin, ankle, foot);
      loft(foot, [
        [0, 0, 0],
        [0.046, 0.123, 0.235, 0.059],
        [0.156, 0.162, 0.388, 0.193],
        [0.237, 0.19, 0.447, 0.223],
        [0.32, 0.197, 0.46, 0.241],
        [0.337, 0, 0, 0.24],
      ]);
      bone(ankle, at(foot, 0, 0.262, 0.631));
      mark(ankle, "Ankle", b + "Knee", b + "Lift", b + "Spread", b + "Turn");
    }
  }
  if (p.anatomical && !solving)
    model.skin = deform(p.kind === "hand" ? handAsset() : bodyAsset(), transforms, p.detail, p.left ? 1 : -1);
  return model;
}
export interface Camera {
  origin: V;
  scale: number;
  distance: number;
  x: number;
  y: number;
  axes: Axes;
}
export function camera(model: Rig, p: Pose): Camera {
  const axes = rx(ry(origin, p.yaw), p.pitch);
  const pts = [
    ...model.bones.flat(),
    ...model.parts.flatMap((o) =>
      o.rings.flatMap(([y, w, d, z = 0, x = 0]) => [
        point(o.frame, x + w, y, z),
        point(o.frame, x - w, y, z),
        point(o.frame, x, y, z + d),
        point(o.frame, x, y, z - d),
      ]),
    ),
  ];
  if (model.skin) {
    const v = model.skin.positions;
    for (let i = 0; i < v.length; i += 3) pts.push([v[i], v[i + 1], v[i + 2]]);
  }
  const rotated = pts.map((v) => point(axes, ...v));
  const mid = (i: number) => {
    const a = rotated.map((v) => v[i]);
    return (Math.max(...a) + Math.min(...a)) / 2;
  };
  const center: V = [mid(0), mid(1), mid(2)];
  const d = p.perspective
    ? (Math.max(...rotated.map((v) => Math.hypot(v[0] - center[0], v[1] - center[1], v[2] - center[2]))) * 240) /
      p.perspective
    : Infinity;
  const k = Math.max(
    ...rotated.map((v) => Math.max(Math.abs(v[0] - center[0]), Math.abs(v[1] - center[1])) / (1 - (v[2] - center[2]) / d)),
  );
  return {
    axes,
    origin: center,
    distance: d,
    scale: (0.44 * p.zoom) / (100 * k),
    x: 0.5 + p.panX / 100,
    y: 0.5 + p.panY / 100,
  };
}
export function project(c: Camera, v: V): V {
  const q = point(c.axes, ...v),
    z = q[2] - c.origin[2];
  const k = c.scale / Math.max(0.08, 1 - z / c.distance);
  return [c.x + (q[0] - c.origin[0]) * k, c.y + (q[1] - c.origin[1]) * k, z * c.scale];
}
// Small damped inverse-kinematics steps in screen space, with the same limits as the controls.
export function pull(p: Pose, c: Camera, index: number, x: number, y: number): Pose {
  const joints = { ...p.joints },
    next = { ...p, joints };
  const handle = () => rig(next, true).handles[index];
  const h = handle();
  if (!h) return p;
  const keys = h.keys.map((key) => parameters[p.kind].find((j) => j.key === key)!);
  const pos = () => project(c, handle().at);
  for (let n = 0; n < 5; n++) {
    for (const k of keys) {
      const [px, py] = pos();
      if (Math.hypot(px - x, py - y) < 0.002) return next;
      const v = joints[k.key];
      joints[k.key] += 1;
      const [a, b] = pos();
      joints[k.key] = v;
      const dx = a - px,
        dy = b - py;
      const step = ((x - px) * dx + (y - py) * dy) / (dx * dx + dy * dy + 0.000001);
      joints[k.key] = clamp(v + clamp(step * 0.64, -15, 15), k.min, k.max);
      if (!Number.isFinite(joints[k.key])) joints[k.key] = v;
    }
  }
  return next;
}
