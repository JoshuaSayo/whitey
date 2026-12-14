import { describe, it, expect } from "vitest";
import { dimensions } from "./hand";
import { gripPose, attachHand, makePose, readPose, presets, parameters } from "./pose";
import { camera, rig, project, pull } from "./rig";
import { type PoseItem, forOutput } from "./types";
import { createDocument, parseDocument, sanitizeItem, serializeDocument } from "./document";
import { exportRegion } from "./export";
import { sketchTape, Timeline } from "./replay";
import { withNewIds } from "./paste";

const guide: PoseItem = { type: "pose", id: "hand", x: 20, y: 50, w: 360, h: 360, pose: makePose(), locked: true };
describe("Draw with Whitey", () => {
  it("blends shape weights safely, varies one digit and clamps malformed settings", () => {
    const hand = makePose();
    const model = rig(hand);
    const p = readPose({
      ...hand,
      detail: { mixLong: 100, mixFine: 100, nailWidth: 400, wristWidth: -30, lightX: -700, IndexLength: 120, unknown: 1 },
    })!;
    const d = dimensions(p.detail);
    expect(d.length("Middle")).toBeCloseTo(1.12);
    expect(d.length("Index")).toBeCloseTo(1.344);
    expect(p.detail).toMatchObject({ nailWidth: 128, wristWidth: 75, lightX: -100 });
    expect(p.detail).not.toHaveProperty("unknown");
    const m = rig({ ...hand, detail: { ...hand.detail, IndexLength: 120, hideWrist: 1, noNails: 1 } });
    expect(model.skin!.tones).toContain(2);
    expect(m.skin!.tones).not.toContain(2);
    expect(m.skin!.positions.length).toBeLessThan(model.skin!.positions.length);
    expect(m.bones.length).toBe(model.bones.length - 1);
    for (const h of model.handles) {
      const at = m.handles.find((a) => a.label === h.label)!.at;
      if (h.group === "index") expect(at).not.toEqual(h.at);
      else expect(at).toEqual(h.at);
    }
  });
  it("applies either or both hands to the wrists and restores independent, bounded hands after reload", () => {
    const hand = makePose(),
      body = makePose("body", 1);
    const fist = gripPose(hand, 100);
    expect(fist.joints.indexBend).toBe(96);
    expect(fist.joints.wristBend).toBe(hand.joints.wristBend);
    const linked = attachHand(body, "both", fist);
    const changed = attachHand(linked, "left", hand);
    expect(linked.hands?.left?.joints).toEqual(fist.joints);
    expect(changed.hands?.right?.joints).toEqual(fist.joints);
    expect(changed.hands?.left?.joints).toEqual(hand.joints);
    expect(rig(body).skin!.positions).not.toEqual(rig(linked).skin!.positions);
    expect(readPose(JSON.parse(JSON.stringify(changed)))).toEqual(changed);
    expect(attachHand(changed, "both").hands).toBeUndefined();
    expect(
      readPose({ ...body, hands: { left: { joints: { thumbTip: 994 }, detail: { mixSoft: 900 } } } })?.hands?.left,
    ).toMatchObject({ joints: { thumbTip: 80 }, detail: { mixSoft: 100 } });
  });
  it("keeps the original silhouette when reopening an existing traced board", () => {
    const legacy = { ...guide, pose: { ...guide.pose, anatomical: undefined } };
    const { doc } = parseDocument(JSON.stringify({ ...createDocument(), version: 12, items: [legacy] }));
    expect(doc.version).toBe(13);
    const p = (doc.items[0] as PoseItem).pose;
    expect(p.anatomical).toBeUndefined();
    expect(rig(p).skin).toBeUndefined();
    expect(rig(p).parts.length).toBeGreaterThan(10);
    expect(readPose({ ...p, anatomical: "yes" })?.anatomical).toBeUndefined();
    expect(rig({ ...p, anatomical: true }).skin).toBeDefined();
  });
  it("keeps the entire skin finite through the joint and proportion limits", () => {
    for (const kind of ["body", "hand"] as const)
      for (const limit of ["min", "max"] as const) {
        let p = makePose(kind);
        p.joints = Object.fromEntries(parameters[kind].map((j) => [j.key, j[limit]]));
        if (kind === "body") p = attachHand(p, "left", makePose("hand", 2));
        const model = rig(p),
          skin = model.skin!;
        expect(skin.positions.every(Number.isFinite)).toBe(true);
        expect(skin.normals.every(Number.isFinite)).toBe(true);
        expect(skin.triangles.every((i) => i * 3 < skin.positions.length)).toBe(true);
        expect(skin.triangles.length).toBeGreaterThan(3 * 12000);
        const mirror = rig({ ...p, left: true }).skin!;
        expect(mirror.positions.every((v, i) => Math.abs(v - (i % 3 ? 1 : -1) * skin.positions[i]) < 0.0001)).toBe(true);
        expect(rig(p, true).skin).toBeUndefined();
        expect(JSON.stringify(p)).not.toContain("positions");
      }
  });
  it("positions the thumb ahead of the curled ring and little fingers in Peace", () => {
    const model = rig(makePose("hand", 2));
    const at = (s: string) => model.handles.find((h) => h.label === s)!.at;
    expect(at("Thumb tip")[2]).toBeGreaterThan(at("Ring tip")[2]);
    expect(at("Thumb tip")[2]).toBeGreaterThan(at("Little tip")[2]);
    expect(at("Index tip")[1]).toBeLessThan(at("Ring tip")[1] - 0.75);
    expect(at("Middle tip")[1]).toBeLessThan(at("Little tip")[1] - 0.75);
    expect(at("Index tip")[0]).toBeGreaterThan(at("Middle tip")[0] + 0.5);
  });
  it("opens format 11 and preserves editable poses, flip, lock and camera in 13", () => {
    const old = { type: "stroke", id: "pen", points: [0, 0, 0.5, 10, 10, 0.5], width: 5, color: "#000000" };
    const { doc } = parseDocument(JSON.stringify({ ...createDocument(), version: 11, items: [old] }));
    expect(doc.version).toBe(13);
    expect(doc.items[0]).toMatchObject(old);
    const body = {
      ...guide,
      id: "body",
      hidden: true as const,
      flipX: true as const,
      rot: 0.7,
      pose: { ...makePose("body", 2), yaw: 57.5, opacity: 33 },
    };
    const next = parseDocument(serializeDocument({ ...doc, items: [guide, body] })).doc;
    expect(next.items).toEqual([guide, body]);
    const copied = withNewIds(next.items);
    expect(copied[1].id).not.toBe("body");
    expect((copied[1] as PoseItem).pose).toEqual(body.pose);
  });
  it("drops invalid geometry and bounds loaded controls without accepting extra joints", () => {
    expect(sanitizeItem({ ...guide, w: -1 })).toBeNull();
    expect(sanitizeItem({ ...guide, pose: { kind: "unknown" } })).toBeNull();
    const p = readPose({
      kind: "hand",
      finish: "bad",
      include: "yes",
      zoom: 99999,
      yaw: Infinity,
      opacity: -1,
      joints: { thumbTip: 500, indexBend: -90, unknown: 1 },
    });
    expect(p).toMatchObject({
      finish: "clay",
      include: false,
      zoom: 350,
      opacity: 5,
      joints: { thumbTip: 80, indexBend: 0 },
    });
    expect(p?.joints).not.toHaveProperty("unknown");
  });
  for (const kind of ["hand", "body"] as const) {
    it("projects all " + kind + " presets and validates every pin against the limits", () => {
      for (let i = 0; i < presets[kind].length; i++) {
        const p = makePose(kind, i);
        expect(readPose(p)).toEqual(p);
        const m = rig(p),
          c = camera(m, p);
        expect(m.handles.length).toBeGreaterThan(8);
        expect(rig(p, true).handles).toEqual(m.handles);
        for (const h of m.handles) {
          const [x, y, z] = project(c, h.at);
          expect(Number.isFinite(z) && x > 0 && x < 1 && y > 0 && y < 1).toBe(true);
          for (const key of h.keys) expect(parameters[kind].some((v) => v.key === key)).toBe(true);
        }
      }
    });
    it("mirrors " + kind + " in 3D and moves a joint closer to the cursor without mutating the original", () => {
      const p = { ...makePose(kind), yaw: 0, pitch: 0, perspective: 0 };
      const m = rig(p),
        c = camera(m, p);
      const i = m.handles.findIndex((h) => h.group === (kind === "hand" ? "index" : "rightArm"));
      const [x, y] = project(c, m.handles[i].at);
      const flipped = rig({ ...p, left: true });
      expect(flipped.handles[i].at[0]).toBeCloseTo(-m.handles[i].at[0]);
      Object.freeze(p.joints);
      const next = pull(p, c, i, x + 0.06, y);
      const [a, b] = project(c, rig(next).handles[i].at);
      expect(Math.hypot(a - x - 0.06, b - y)).toBeLessThan(0.06);
      expect(readPose(next)).toEqual(next);
    });
  }
  it("omits study material from rendered exports and protects earlier frames after opt-out", () => {
    const included = { ...guide, pose: { ...guide.pose, include: true } };
    const screen = { minX: 0, minY: 0, maxX: 1000, maxY: 1000 };
    expect(exportRegion([guide], "board", new Set(), screen)).toBeNull();
    expect(exportRegion([guide], "screen", new Set(), screen)?.items).toEqual([]);
    expect(exportRegion([included], "selection", new Set([guide.id]), screen)?.items).toEqual([included]);
    expect(forOutput({ ...included, hidden: true })).toBe(false);
    const tape = sketchTape([included]);
    expect(new Timeline(tape).art).toEqual([included]);
    expect(new Timeline(tape, new Set(), false, [guide]).art).toEqual([]);
  });
});
