import { clamp, type Pose } from "../model/pose";
import { rig, point, project, camera, type Camera, type Rig, type V } from "../model/rig";
import type { PoseItem } from "../model/types";

type Vertex = [number, number, number, number];
const unit = (x: number, y: number, z: number) => 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
const ink = [49, 43, 78],
  paper = [255, 248, 226];
const low = [
  [112, 99, 143],
  [116, 101, 141],
  [146, 107, 134],
  [101, 85, 133],
];
const high = [paper, [255, 234, 204], [255, 221, 213], [220, 190, 166]];
function ramp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}
function mesh(ctx: CanvasRenderingContext2D, m: Rig, cam: Camera, p: Pose, n: number, fast: boolean, focus?: string) {
  const size = n * n,
    depth = new Float32Array(size).fill(-100),
    shade = new Float32Array(size);
  const owner = new Uint16Array(size);
  const { lightX, lightY, strength } = p.detail;
  const lx = lightX / 100,
    ly = lightY / 100,
    lz = Math.sqrt(Math.max(0, 1 - lx * lx - ly * ly));
  const lightScale = (unit(lx, ly, lz) * strength) / 100;
  const steps = fast ? 16 : 32;
  function triangle(a: Vertex, b: Vertex, c: Vertex, id: number) {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      ex = c[0] - a[0],
      ey = c[1] - a[1],
      det = dx * ey - dy * ex;
    if (Math.abs(det) < 1e-6) return;
    const x0 = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]))),
      x1 = Math.min(n - 1, Math.floor(Math.max(a[0], b[0], c[0])));
    const y0 = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]))),
      y1 = Math.min(n - 1, Math.floor(Math.max(a[1], b[1], c[1])));
    const du = ey / det,
      dv = -dy / det;
    for (let y = y0; y <= y1; y++) {
      let u = (x0 - a[0]) * du - ((y - a[1]) * ex) / det,
        v = (x0 - a[0]) * dv + ((y - a[1]) * dx) / det;
      for (let x = x0; x <= x1; x++, u += du, v += dv) {
        if (u < -0.00001 || v < -0.00001 || u + v > 1.00001) continue;
        const z = a[2] + (b[2] - a[2]) * u + (c[2] - a[2]) * v,
          i = y * n + x;
        if (z > depth[i]) {
          depth[i] = z;
          owner[i] = id;
          shade[i] = a[3] + (b[3] - a[3]) * u + (c[3] - a[3]) * v;
        }
      }
    }
  }
  const focusParts = m.parts.map((k) => k.group === focus);
  m.parts.forEach(({ frame: f, rings }, id) => {
    let prev: Vertex[] = [];
    for (let r = 0; r < rings.length; r++) {
      const [y, w, h, z = 0, x = 0] = rings[r],
        before = rings[Math.max(0, r - 1)],
        after = rings[Math.min(r + 1, rings.length - 1)];
      const row: Vertex[] = [];
      for (let k = 0; k < steps; k++) {
        const a = (k * Math.PI * 2) / steps,
          c = Math.cos(a),
          s = Math.sin(a);
        const [px, py, pz] = project(cam, point(f, x + c * w, y, z + s * h));
        // The slope along each loft changes its normal at shoulders, knuckles and fingertips.
        const nx = c * (h || 1),
          nz = s * (w || 1);
        const ny =
          -(
            nx * ((after[4] ?? 0) - (before[4] ?? 0) + c * (after[1] - before[1])) +
            nz * ((after[3] ?? 0) - (before[3] ?? 0) + s * (after[2] - before[2]))
          ) /
          (after[0] - before[0]);
        const ax = nx * f.x[0] + ny * f.y[0] + nz * f.z[0],
          ay = nx * f.x[1] + ny * f.y[1] + nz * f.z[1],
          az = nx * f.x[2] + ny * f.y[2] + nz * f.z[2];
        const [vx, vy, vz] = point(cam.axes, ax, ay, az),
          len = unit(vx, vy, vz);
        const light = clamp((lx * vx + ly * vy + lz * vz) * len * 0.52 * lightScale + 0.53, 0, 1);
        row.push([px * n - 0.5, py * n - 0.5, pz, light]);
      }
      if (prev.length)
        for (let k = 0; k < steps; k++) {
          const l = (k + 1) % steps;
          triangle(prev[k], prev[l], row[l], id + 1);
          triangle(prev[k], row[l], row[k], id + 1);
        }
      prev = row;
    }
  });
  const tones = m.parts.map((k) => k.tone);
  if (m.skin) {
    const { positions: v, normals, groups, triangles, labels, tones: color } = m.skin;
    for (const group of groups)
      for (let tone = 0; tone < 4; tone++) {
        tones.push(tone);
        focusParts.push(group === focus);
      }
    const vertices: Vertex[] = [];
    for (let i = 0; i < v.length; i += 3) {
      const [x, y, z] = project(cam, [v[i], v[i + 1], v[i + 2]]);
      const [nx, ny, nz] = point(cam.axes, normals[i], normals[i + 1], normals[i + 2]);
      const len = unit(nx, ny, nz);
      const light = clamp((lx * nx + ly * ny + lz * nz) * len * 0.55 * lightScale + 0.51, 0, 1);
      vertices.push([x * n - 0.5, y * n - 0.5, z, light]);
    }
    for (let i = 0; i < triangles.length; i += 3) {
      const a = triangles[i],
        b = triangles[i + 1],
        c = triangles[i + 2];
      const label = labels[b] === labels[c] ? labels[b] : labels[a];
      const tone = color[b] === color[c] ? color[b] : color[a];
      triangle(vertices[a], vertices[b], vertices[c], m.parts.length + label * 4 + tone + 1);
    }
  }
  const img = ctx.createImageData(n, n),
    data = img.data,
    step = Math.max(1, Math.round(n / (m.skin ? 355 : 485)));
  const flat = p.finish === "ink",
    forms = p.finish === "forms";
  const edges = [step, -step, n * step, -n * step];
  for (let i = 0; i < size; i++) {
    const id = owner[i] - 1;
    if (id < 0) continue;
    const tone = tones[id];
    let edge = 0;
    for (const dir of edges) {
      const q = i + dir;
      if (!owner[q]) {
        edge = 1;
        break;
      }
      if (m.skin) {
        // Ink only the near lip of an occlusion, never the bone weight boundaries.
        const jump = depth[i] - depth[q];
        if (
          jump > Math.max(p.kind === "hand" ? 0.012 : 0.006, (step * 3) / n) &&
          jump > 1.9 * Math.abs(depth[i] - depth[i - dir])
        )
          edge = Math.max(edge, 0.94);
        else if (tone === 2 && tones[owner[q] - 1] !== 2) edge = Math.max(edge, 0.52);
        continue;
      }
      if (owner[q] !== id + 1)
        edge = Math.max(
          edge,
          Math.abs(depth[i] - depth[q]) > 0.012
            ? 0.91
            : p.kind === "hand" && !forms && tone !== 2 && m.parts[owner[q] - 1].tone !== 2
              ? flat
                ? 0.06
                : 0.035
              : 0.48,
        );
    }
    const t = m.skin ? shade[i] ** 1.6 : shade[i],
      lit = clamp(t * 0.87 + 0.12, 0, 1);
    for (let c = 0; c < 3; c++) {
      let value = flat ? 255 : forms ? ramp([194, 173, 252][c], 255, lit) : ramp(low[tone][c], high[tone][c], lit);
      if (focusParts[id]) value = ramp(value, [162, 135, 251][c], 0.36);
      data[i * 4 + c] = ramp(value, ink[c], edge * (flat ? 1 : 0.8));
    }
    data[i * 4 + 3] = flat && edge === 0 ? 0 : flat ? Math.round(edge * 255) : 255;
  }
  ctx.putImageData(img, 0, 0);
}
function lines(ctx: CanvasRenderingContext2D, m: Rig, c: Camera, p: Pose, n: number) {
  const gesture = p.finish === "gesture";
  function trace(path: V[], color: string, width: number) {
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = width * n;
    path.forEach((v, i) => {
      const [x, y] = project(c, v);
      if (i) ctx.lineTo(x * n, y * n);
      else ctx.moveTo(x * n, y * n);
    });
    ctx.stroke();
  }
  ctx.lineCap = ctx.lineJoin = "round";
  if (gesture && p.kind === "body") {
    const head = m.head ?? m.parts.find((part) => part.group === "head")!.frame;
    const [x, y, z] = project(c, head.o),
      [u, v] = project(c, point(head, 0, -0.56));
    const radius = ((n * 0.425 * p.joints.sizeHead) / 100) * (c.scale / (1 - z / (c.scale * c.distance)));
    ctx.beginPath();
    ctx.ellipse(
      n * x,
      n * y,
      radius,
      Math.max(radius, Math.hypot(u - x, v - y) * n),
      Math.atan2(v - y, u - x) + Math.PI / 2,
      0,
      2 * Math.PI,
    );
    ctx.strokeStyle = "#554890";
    ctx.lineWidth = n * 0.005;
    ctx.stroke();
  }
  if (gesture || p.finish === "forms" || p.detail.showBones) {
    for (const b of m.bones) trace(b, "#554890", gesture ? 0.0065 : 0.0035);
    for (const path of m.guides) trace(path, "#cb596f", 0.004);
    for (const h of m.handles) {
      const [x, y] = project(c, h.at);
      ctx.beginPath();
      ctx.arc(x * n, y * n, n * (gesture ? 0.012 : 0.007), 0, 2 * Math.PI);
      ctx.fillStyle = "#fffbf4";
      ctx.fill();
      ctx.lineWidth = n * 0.003;
      ctx.strokeStyle = "#6753ab";
      ctx.stroke();
    }
  } else if (!p.anatomical && p.kind === "body" && Math.abs(p.yaw + p.joints.spineTwist + p.joints.headTurn) < 78) {
    for (const path of m.guides.slice(2)) trace(path, "#5d496e88", 0.0018);
  }
}
interface Preview {
  pose: Pose;
  model: Rig;
}
// The preview retains only its latest surface. Camera gestures can reuse it,
// while an edit to any immutable input invalidates it immediately.
export function previewRig(p: Pose, previous?: Preview): Preview {
  const old = previous?.pose;
  if (
    previous &&
    old &&
    p.kind === old.kind &&
    p.left === old.left &&
    p.anatomical === old.anatomical &&
    p.joints === old.joints &&
    p.detail === old.detail &&
    p.hands === old.hands
  )
    return previous;
  return { pose: p, model: rig(p) };
}
export function paintPose(
  canvas: HTMLCanvasElement,
  p: Pose,
  n: number,
  fast = false,
  fixed?: Camera,
  focus?: string,
  previous?: Preview,
) {
  const { model } = previewRig(p, previous),
    cam = fixed ?? camera(model, p);
  if (canvas.width !== n || canvas.height !== n) {
    canvas.width = canvas.height = n;
  }
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, n, n);
  if (p.finish !== "gesture") mesh(ctx, model, cam, p, n, fast, focus);
  lines(ctx, model, cam, p, n);
  return { model, cam, pose: p };
}
// Bound the derived bitmaps independently of undo and replay history.
const cache = new Map<Pose, HTMLCanvasElement>();
export const forgetPosePictures = () => cache.clear();
export function drawPose(ctx: CanvasRenderingContext2D, it: PoseItem) {
  const p = it.pose;
  const matrix = ctx.getTransform(),
    pixels = Math.max(it.w, it.h) * Math.hypot(matrix.a, matrix.b);
  const n = pixels < 320 ? 448 : pixels < 700 ? 896 : 1408;
  let canvas = cache.get(p);
  if (!canvas || canvas.width < n) {
    canvas = canvas ?? document.createElement("canvas");
    paintPose(canvas, p, n);
  }
  cache.delete(p);
  cache.set(p, canvas);
  while (cache.size > 8) {
    const key = cache.keys().next().value!;
    const old = cache.get(key)!;
    cache.delete(key);
    old.width = old.height = 0;
  }
  ctx.save();
  ctx.globalAlpha *= p.opacity / 100;
  ctx.translate(it.x + (it.flipX ? it.w : 0), it.y + (it.flipY ? it.h : 0));
  ctx.scale(it.flipX ? -1 : 1, it.flipY ? -1 : 1);
  ctx.drawImage(canvas, 0, 0, it.w, it.h);
  ctx.restore();
}
