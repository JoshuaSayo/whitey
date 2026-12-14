import { Matrix4 as M, Quaternion as Q, Vector3 as Vec } from "three";
import { dimensions } from "./hand";
import { clamp, fingers, rad, type Values } from "./pose";
import { basis, bodyAsset, handAsset, xyz, type Transforms } from "./skin";
import type { Axes, Rig, V } from "./rig";

const up = new Vec(0, 1, 0);
const palmAxes = new M().makeBasis(new Vec(1, 0, 0), new Vec(0, 0, -1), new Vec(0, -1, 0));
const local = (v: V, m: M): V => new Vec(...v).applyMatrix4(m).toArray();
const scale = (x: number, y: number, z: number) => new M().makeScale(x, y, z);
const offset = (x: number, y: number, z: number) => new M().makeTranslation(x, y, z);
const spreadAxis = new Vec(1, 0, 0),
  flexAxis = new Vec(0, 0, 1);
const rotate = (axis: Vec, deg: number) => new Q().setFromAxisAngle(axis, rad(deg));

// Innerscene's rest hand already has a gentle curl. Neutralize that before applying
// the editor's angles. Keep the second and third joints in their own hinge planes.
const restCurl = [
  [11, 15, 18],
  [12, 18, 18],
  [13, 19, 20],
  [13, 16, 19],
];
const opposition = [
  [0.31, 0.6, 0.88],
  [-0.76, 0.5, 0.55],
  [-0.95, 0.24, -0.28],
];
export function poseHand(frame: Axes, j: Values, v: Values, rig?: Rig) {
  const { rest, inverse } = handAsset();
  const shape = dimensions(v),
    single = !!rig;
  const mount = basis(frame)
    .multiply(scale(11.75, 11.75, 11.75))
    .multiply(offset(single ? -0.028 : -0.022, single ? -0.027 : -0.013, 0.055));
  const stretch = scale(shape.width, shape.height, shape.depth);
  const root = palmAxes.clone().multiply(rest.hand_r);
  const skin: Transforms = { hand_r: mount.clone().multiply(stretch).multiply(palmAxes) };
  const center = local([0.032, 0.059, -0.115], skin.hand_r);
  const mark = (at: V, group: string, label: string, ...keys: string[]) => rig?.handles.push({ at, group, label, keys });
  if (rig) {
    rig.bones.push([frame.o, center]);
    mark(center, "wrist", "Palm", "wristSide", "wristBend", "wristTwist");
    rig.guides.push(
      [
        [-0.002, 0.055, -0.03],
        [-0.012, 0.059, -0.106],
        [0.023, 0.061, -0.126],
        [0.078, 0.06, -0.123],
        [0.059, 0.055, -0.03],
        [-0.002, 0.055, -0.03],
      ].map((p) => local(p as V, skin.hand_r)),
    );
  }
  for (let i = 0; i < 5; i++) {
    const thumb = i === 4,
      name = fingers[(i + 1) % 5],
      key = name.toLowerCase();
    const radius = shape.thickness(name),
      length = shape.length(name);
    let parent = "hand_r",
      pose = root,
      closed = root,
      previous = thumb ? frame.o : center;
    for (let k = 0; k < 3; k++) {
      const bone = (key === "little" ? "pinky" : key) + "_0" + (k + 1) + "_r";
      const bind = inverse[parent].clone().multiply(rest[bone]);
      const t = new Vec(),
        q = new Q(),
        s = new Vec();
      bind.decompose(t, q, s);
      if (thumb) {
        // Opposition swings the metacarpal across the palm. Interpolate in local
        // space so each hinge still responds independently throughout the motion.
        const dir = new Vec(...opposition[k]).transformDirection(closed.clone().invert());
        const target = q.clone().premultiply(new Q().setFromUnitVectors(up.clone().applyQuaternion(q), dir));
        closed = closed.clone().multiply(new M().compose(t, target, s));
        const amount = clamp((j.thumbBase - 16) / 38, 0, 1);
        q.slerp(target, amount);
        if (!k)
          q.multiply(rotate(spreadAxis, 46 - 30 * amount - j.thumbSpread)).multiply(
            rotate(flexAxis, 16 + 38 * amount - j.thumbBase),
          );
        else q.multiply(rotate(flexAxis, (k === 1 ? 9 + 42 * amount - j.thumbBend : 8 + 31 * amount - j.thumbTip) * 0.74));
      } else {
        const bend = j[key + ["Base", "Bend", "Tip"][k]] / [71, 96, 54][k];
        if (!k)
          q.multiply(
            rotate(spreadAxis, -([-10, 0, 7, 14][i] + j[key + "Spread"] * 0.88 + [-2, 0, 1, 3][i] * Math.max(0, bend))),
          );
        q.multiply(rotate(flexAxis, restCurl[i][k] * (1 - bend) - [67, 85, 53][k] * bend));
      }
      if (!k) {
        const anchor = t.clone().applyMatrix4(root).applyMatrix4(stretch);
        pose = root
          .clone()
          .multiply(new M().compose(t, q, s))
          .setPosition(anchor);
      } else {
        pose = pose.clone().multiply(new M().compose(t.multiplyScalar(length), q, s));
      }
      const joint = mount.clone().multiply(pose);
      const r = radius * (k === 1 ? shape.knuckle : 1);
      skin[bone] = joint
        .clone()
        .multiply(scale(r, length, r))
        .multiply(inverse[bone]);
      if (rig) {
        const at = xyz(joint);
        rig.bones.push([previous, at]);
        if (k === 1) mark(at, key, name + (thumb ? " base" : " knuckle"), key + "Spread", key + "Base");
        if (k === 2) {
          const tip = local([0, [0.026, 0.025, 0.027, 0.02, 0.029][i] * length, 0], joint);
          rig.bones.push([at, tip]);
          mark(tip, key, name + " tip", key + "Spread", key + "Bend", key + "Base", key + "Tip");
        }
        previous = at;
      }
      parent = bone;
    }
  }
  return skin;
}

// The two CC0 meshes share the same bind landmarks, with different world axes
// and bone rolls. Transfer deformations through the wrist, including the mirror.
export function mountHand(out: Transforms, side: string, hand: Transforms) {
  const shift = handAsset().rest.hand_r.clone().multiply(bodyAsset().inverse.hand_r);
  if (side === "left") shift.multiply(scale(-1, 1, 1));
  for (const [name, m] of Object.entries(hand))
    out[side === "left" ? name.replace(/_r$/, "_l") : name] = m.clone().multiply(shift);
}

const down = scale(1, -1, 1);
const restPoint = (bone: string) => new Vec(...xyz(bodyAsset().rest[bone])).applyMatrix4(down);
function anchor(f: Axes, src: Vec, sx: number, sy: number, sz: number) {
  return basis(f)
    .multiply(scale(sx, sy, sz))
    .multiply(offset(-src.x, -src.y, -src.z))
    .multiply(down);
}
export function torso(root: Axes, spine: Axes, head: Axes, sw: number, hw: number): Transforms {
  const hip = new Vec(0, -0.924, 0);
  const pelvis = anchor(root, hip, hw * 4.05, 4.05, 4.05);
  const torso = anchor(spine, hip, sw * 4.05, 4.05, 4.05);
  const waist = anchor(spine, hip, (sw + hw) * 2.025, 4.05, 4.05);
  return {
    Root: pelvis,
    pelvis,
    spine_01: waist,
    spine_02: waist,
    spine_03: torso,
    neck_01: anchor(spine, hip, 4.05, 4.05, 4.05),
    head: anchor(head, new Vec(0, -1.559, 0.051), 4.35, 4.35, 4.35),
    clavicle_l: torso,
    clavicle_r: torso,
  };
}
// Align each limb's actual bind plane with the editor's hinge plane. Preserve
// thickness as the user changes limb length and keep both ends on their pins.
export function limb(out: Transforms, side: string, arm: boolean, a: Axes, b: Axes, end: Axes, foot?: Axes) {
  const suffix = side === "left" ? "_l" : "_r";
  const [first, second, last] = (arm ? ["upperarm", "lowerarm", "hand"] : ["thigh", "calf", "foot"]).map((n) => n + suffix);
  const from = restPoint(first),
    mid = restPoint(second),
    to = restPoint(last);
  const u = mid.clone().sub(from),
    v = to.clone().sub(mid);
  const x = (arm ? u.clone().cross(v) : v.clone().cross(u)).normalize();
  const segment = (f: Axes, next: Axes, base: Vec, dir: Vec) => {
    const y = dir.clone().normalize(),
      z = x.clone().cross(y);
    const src = new M().makeBasis(x, y, z).setPosition(base);
    const k = new Vec(...f.o).distanceTo(new Vec(...next.o)) / dir.length();
    return basis(f)
      .multiply(scale(4.05, k, 4.05))
      .multiply(src.invert())
      .multiply(down);
  };
  out[first] = segment(a, b, from, u);
  out[second] = segment(b, end, mid, v);
  if (foot) out[last] = out["ball" + suffix] = anchor(foot, to, 4.05, 4.05, 4.05);
}
