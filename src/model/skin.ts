import { Matrix4, Vector3 } from "three";
import palm from "./hand.bin?url&inline";
import figure from "./body.bin?url&inline";
import type { Axes, V } from "./rig";
import { dimensions } from "./hand";
import type { Values } from "./pose";

export type Transforms = Record<string, Matrix4>;
export interface Skin {
  positions: Float32Array;
  normals: Float32Array;
  triangles: Uint16Array;
  groups: string[];
  labels: Uint8Array;
  tones: Uint8Array;
}
export function basis(f: Axes) {
  return new Matrix4().makeBasis(new Vector3(...f.x), new Vector3(...f.y), new Vector3(...f.z)).setPosition(...f.o);
}
export const xyz = (m: Matrix4): V => [m.elements[12], m.elements[13], m.elements[14]];

// These are build assets, never board data. Decode once, only if a guide is used.
// The header holds inverse binds. The remaining four buffers share the same allocation.
function decode(uri: string, isHand: boolean) {
  const raw = atob(uri.slice(uri.indexOf(",") + 1));
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  const buf = bytes.buffer;
  const start = new DataView(buf).getUint32(0, true);
  const { bones, count }: { bones: [string, number[]][]; count: number } = JSON.parse(raw.slice(4, start));
  const positions = new Float32Array(buf, start, count * 3),
    ids = new Uint8Array(buf, start + count * 12, count * 4),
    weights = new Uint8Array(buf, start + count * 16, count * 4),
    triangles = new Uint16Array(buf, start + count * 20);
  const inverse: Transforms = {},
    rest: Transforms = {};
  const names = bones.map(([name, bind]) => {
    inverse[name] = new Matrix4().fromArray(bind);
    rest[name] = inverse[name].clone().invert();
    return name;
  });
  const groups = names.map((name) => {
    if (isHand) return name.startsWith("hand") ? "wrist" : name.split("_")[0].replace("pinky", "little");
    if (name === "head" || name === "neck_01") return "head";
    if (!/_[lr]$/.test(name)) return "spine";
    return (
      (name.endsWith("_l") ? "left" : "right") +
      (/^(thigh|calf|foot|ball)/.test(name) ? "Leg" : /arm|clavicle/.test(name) ? "Arm" : "Hand")
    );
  });
  const labels = new Uint8Array(count);
  const features: { index: number; x: number; y: number; z: number; name: string }[] = [];
  for (let i = 0; i < count; i++) {
    let best = i * 4;
    for (let k = 1; k < 4; k++) if (weights[i * 4 + k] > weights[best]) best = i * 4 + k;
    const id = (labels[i] = ids[best]),
      name = names[id];
    if (isHand && name.endsWith("_03_r")) {
      const { x, y, z } = new Vector3().fromArray(positions, i * 3).applyMatrix4(inverse[name]);
      features.push({ index: i, x, y, z, name });
    }
  }
  return {
    names,
    groups,
    labels,
    positions,
    triangles,
    inverse,
    rest,
    ids,
    weights,
    features,
    cuff: isHand ? wrist(triangles, count) : undefined,
  };
}
type Asset = ReturnType<typeof decode>;
let hand: Asset | undefined, body: Asset | undefined;
export const handAsset = () => (hand ??= decode(palm, true));
export const bodyAsset = () => (body ??= decode(figure, false));

// Replace the flat cut on the source hand with a continuous wrist. The source
// checksum fixes the topology. Follow two edge loops out from the cap center.
function wrist(triangles: Uint16Array, count: number) {
  // The cap is the only high-valence triangle fan on this mesh.
  const degree = new Uint16Array(count);
  for (const index of triangles) degree[index]++;
  const center = degree.indexOf(48);
  if (center < 0) throw Error("Missing wrist cap");
  let removed = new Set([center]);
  const border = new Map<number, number>();
  let faces: number[] = [];
  for (let pass = 0; pass < 3; pass++) {
    const next = new Set(removed);
    const edges = new Set<number>();
    faces = [];
    for (let i = 0; i < triangles.length; i += 3) {
      const a = triangles[i],
        b = triangles[i + 1],
        c = triangles[i + 2];
      if (!removed.has(a) && !removed.has(b) && !removed.has(c)) {
        faces.push(a, b, c);
        continue;
      }
      for (let j = 0; j < 3; j++) {
        const u = triangles[i + j],
          v = triangles[i + ((j + 1) % 3)];
        next.add(u);
        if (!edges.delete(v * count + u)) edges.add(u * count + v);
      }
    }
    removed = next;
    if (pass === 2) for (const edge of edges) border.set(Math.floor(edge / count), edge % count);
  }
  const ring = [...border.keys()];
  for (let i = 1; i < ring.length; i++) ring[i] = border.get(ring[i - 1])!;
  const end = count + bands.length * ring.length;
  for (let row = 0; row < bands.length; row++) {
    for (let i = 0; i < ring.length; i++) {
      const j = (i + 1) % ring.length;
      const a = count + row * ring.length + i,
        b = count + row * ring.length + j;
      const u = row === 0 ? ring[i] : a - ring.length,
        v = row === 0 ? ring[j] : b - ring.length;
      faces.push(u, v, b, u, b, a);
      if (row === bands.length - 1) faces.push(a, b, end);
    }
  }
  return { ring, faces: Uint16Array.from(faces), end };
}
const bands = [
  // distance down forearm, width, thickness, weight of unbent forearm
  [0.075, 0.382, 0.222, 0.24],
  [0.19, 0.367, 0.225, 0.53],
  [0.33, 0.36, 0.235, 0.8],
  [0.5, 0.378, 0.256, 0.94],
  [0.74, 0.423, 0.286, 1],
  [0.79, 0.434, 0.295, 1],
  [0.8, 0.427, 0.29, 1],
];
function extend(
  positions: Float32Array,
  src: Float32Array,
  cuff: ReturnType<typeof wrist>,
  frame: Matrix4,
  fore: Matrix4,
  width: number,
) {
  const { ring, end } = cuff;
  // Tangents from both ends of the wrist avoid a seam at the join.
  const first = ring[0] * 3;
  const start = Math.atan2((0.055 - src[first + 1]) / 0.019, (src[first] - 0.027) / 0.034);
  for (let i = 0; i < ring.length; i++) {
    const angle = start + (i * 2 * Math.PI) / ring.length;
    for (let row = 0; row < bands.length; row++) {
      const [d, w, h, t] = bands[row];
      const v = new Vector3(Math.cos(angle) * w * width, -d, Math.sin(angle) * h * width);
      const a = v.clone().applyMatrix4(frame),
        b = v.applyMatrix4(fore);
      a.lerp(b, t).toArray(positions, src.length + 3 * (row * ring.length + i));
    }
  }
  new Vector3(0, -0.8, 0).applyMatrix4(fore).toArray(positions, end * 3);
}

export function deform(asset: Asset, transforms: Transforms, detail: Values, winding: number): Skin {
  const { positions: src, ids, weights, groups } = asset;
  const cuff = !detail.hideWrist && asset.cuff;
  const triangles = cuff ? cuff.faces : asset.triangles;
  const labels = cuff ? new Uint8Array(cuff.end + 1) : asset.labels;
  if (cuff) labels.set(asset.labels);
  const matrices = asset.names.map((name) => transforms[name].elements);
  const positions = new Float32Array(labels.length * 3),
    normals = new Float32Array(labels.length * 3),
    tones = new Uint8Array(labels.length);
  for (let i = 0, v = 0; i < src.length; i += 3, v += 4) {
    const x = src[i],
      y = src[i + 1],
      z = src[i + 2];
    let u = 0,
      w = 0,
      t = 0,
      sum = 0;
    for (let j = v; j < v + 4; j++) {
      const k = weights[j];
      if (!k) continue;
      const m = matrices[ids[j]];
      u += (m[0] * x + m[4] * y + m[8] * z + m[12]) * k;
      w += (m[1] * x + m[5] * y + m[9] * z + m[13]) * k;
      t += (m[2] * x + m[6] * y + m[10] * z + m[14]) * k;
      sum += k;
    }
    positions[i] = u / sum;
    positions[i + 1] = w / sum;
    positions[i + 2] = t / sum;
    if (asset === hand && detail.showVeins && y > 0.064 && z < -0.038 && z > -0.116) {
      const line = (x - 0.028) * Math.sign(x - 0.028) + 0.002 * Math.sin(z * 136);
      if (Math.abs(line + z * 0.34 + 0.009) < 0.0035) tones[v / 4] = 3;
    }
  }
  if (cuff) extend(positions, src, cuff, transforms.palm, transforms.fore, dimensions(detail).wrist);
  // A nail is a mark on the dorsal surface. It cannot float in front of a curled finger.
  if (!detail.noNails)
    for (const { x, y, z, name, index } of asset.features) {
      const thumb = name.startsWith("thumb"),
        small = name.startsWith("pinky");
      if ((thumb ? z : x) > -0.001) continue;
      const length = thumb ? 0.03 : small ? 0.021 : 0.027;
      const u = Math.abs(thumb ? x : z) / ((thumb ? 0.008 : small ? 0.005 : 0.0065) * detail.nailWidth * 0.01);
      const v = Math.abs(y / length - 0.68) / (0.255 * detail.nailLength * 0.01);
      const exponent = 2 + 0.05 * detail.squareness;
      if (u ** exponent + v ** exponent <= 1) tones[index] = 2;
    }
  // Rebuild smooth normals after skinning, so knuckle highlights follow the deformed surface.
  for (let i = 0; i < triangles.length; i += 3) {
    const a = triangles[i] * 3,
      b = triangles[i + 1] * 3,
      c = triangles[i + 2] * 3;
    const x = positions[b] - positions[a],
      y = positions[b + 1] - positions[a + 1],
      z = positions[b + 2] - positions[a + 2];
    const u = positions[c] - positions[a],
      v = positions[c + 1] - positions[a + 1],
      w = positions[c + 2] - positions[a + 2];
    const nx = y * w - z * v,
      ny = z * u - x * w,
      nz = x * v - y * u;
    const scale = winding / (Math.hypot(nx, ny, nz) || 1);
    for (let k = i; k < i + 3; k++) {
      const idx = 3 * triangles[k];
      normals[idx] += nx * scale;
      normals[idx + 1] += ny * scale;
      normals[idx + 2] += nz * scale;
    }
  }
  return { positions, normals, triangles, groups, labels, tones };
}
