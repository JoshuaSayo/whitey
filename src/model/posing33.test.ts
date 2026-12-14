import { describe, it, expect } from "vitest";
import { rig, camera, project, type V } from "./rig";
import { makePose, attachHand, presets, readPose, sides, type Pose } from "./pose";
import {
  mirrorLimb,
  poseWarnings,
  plantFeet,
  togglePin,
  constrain,
  shapeHand,
  curlHand,
  interaction,
  interactions,
} from "./posing";

const change = (p: Pose, joints: Pose["joints"]) => ({ ...p, joints: { ...p.joints, ...joints } });
const at = (p: Pose, group: string, label: string) =>
  rig(p, true).handles.find((h) => h.group === group && h.label === label)!.at;
const distance = (a: V, b: V) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

describe("Pose tools", () => {
  it("mirrors only the requested arm, including its linked fingers, and leaves the input alone", () => {
    const source = attachHand(makePose("body", 1), "right", makePose("hand", 2));
    Object.freeze(source.joints);
    const next = mirrorLimb(source, "rightArm");
    expect(next.joints.leftArmLift).toBe(102);
    expect(next.joints.leftHandGrip).toBe(0);
    expect(next.hands?.left?.joints).toEqual(source.hands?.right?.joints);
    expect(next.joints.leftLegSpread).toBe(13);
    expect(source.hands?.left).toBeUndefined();
    expect(mirrorLimb(source, "leftArm").hands?.right).toBeUndefined();
    const leg = mirrorLimb(source, "leftLeg");
    expect(leg.joints.rightLegSpread).toBe(13);
    expect(leg.joints.rightArmLift).toBe(102);
    expect(readPose(next)).toEqual(next);
  });
  it("keeps both wrists at their world positions through torso, shoulder and elbow edits in either orientation", () => {
    for (const left of [false, true]) {
      const start = change({ ...makePose("body"), left }, { leftArmElbow: 83, rightArmElbow: 80 });
      const pins = togglePin(start, togglePin(start, {}, "rightArm"), "leftArm");
      const moved = constrain(start, change(start, { spineLean: 6, sizeShoulders: 106, rightArmLift: 24 }), pins);
      expect(moved.pose.joints.spineLean).toBeCloseTo(6);
      expect(moved.pose.joints.sizeShoulders).toBeCloseTo(106);
      expect(moved.pose.joints.rightArmLift).not.toBe(start.joints.rightArmLift);
      for (const side of sides)
        expect(distance(at(moved.pose, side + "Arm", "Wrist"), at(start, side + "Arm", "Wrist"))).toBeLessThan(0.002);
      expect(readPose(moved.pose)).toEqual(moved.pose);
      expect(togglePin(start, pins, "leftArm").leftArm).toBeUndefined();
    }
  });
  it("stops unreachable adjustments and explains the limit instead of stretching a pinned wrist", () => {
    const start = makePose("body");
    const moved = constrain(start, change(start, { sizeArms: 76 }), togglePin(start, {}, "leftArm"));
    expect(distance(at(start, "leftArm", "Wrist"), at(moved.pose, "leftArm", "Wrist"))).toBeLessThan(0.002);
    expect(moved.limit).toMatch(/left wrist/i);
  });
  it("plants both soles level on a common plane, then keeps feet pinned when the knees move", () => {
    const start = makePose("body", 3);
    const { pose, pins } = plantFeet(start);
    expect(readPose(pose)).toEqual(pose);
    const y = at(pose, "rightLeg", "Ankle")[1];
    expect(at(pose, "leftLeg", "Ankle")[1]).toBeCloseTo(y, 6);
    for (const side of sides) {
      const a = at(pose, side + "Leg", "Ankle");
      const toe = rig(pose, true).bones.find(([v]) => distance(v, a) < 0.0001)![1];
      expect(toe[1] - y).toBeCloseTo(0.262, 5);
      expect(pins[(side + "Leg") as "leftLeg" | "rightLeg"]).toBeDefined();
    }
    const moved = constrain(pose, change(pose, { rightLegSpread: 9, spineBend: -12 }), pins);
    expect(moved.pose.joints.spineBend).toBe(-12);
    expect(distance(at(pose, "rightLeg", "Ankle"), at(moved.pose, "rightLeg", "Ankle"))).toBeLessThan(0.002);
  });
  it("flags extreme combined angles while allowing stylized poses", () => {
    expect(poseWarnings(makePose("body"))).toEqual([]);
    expect(poseWarnings(change(makePose("body"), { headTurn: 78, headTilt: 35 })).join(" ")).toMatch(/head|neck/i);
    expect(poseWarnings(change(makePose(), { wristBend: 69, wristSide: 30 })).join(" ")).toMatch(/wrist/i);
  });
  it("reduces finger crossings and overcurl in an edited hand without touching a loaded pose", () => {
    const hand = change(makePose(), {
      indexSpread: -22,
      middleSpread: 17,
      indexBend: 105,
      indexBase: 85,
      indexTip: 75,
    });
    const before = JSON.stringify(hand);
    const next = shapeHand(hand);
    expect(next.joints.indexSpread).toBeGreaterThanOrEqual(next.joints.middleSpread - 3);
    expect(next.joints.indexBend + next.joints.indexBase + next.joints.indexTip).toBeLessThan(250);
    expect(JSON.stringify(hand)).toBe(before);
    expect(readPose(next)).toEqual(next);
  });
  it("keeps the Peace finger fan intact when editing just the wrist", () => {
    const before = makePose("hand", 2);
    const next = shapeHand(change(before, { wristTwist: 35 }), before);
    expect(next.joints).toEqual({ ...before.joints, wristTwist: 35 });
  });
  it("keeps full wrist bends possible but eases combined twist, bend, and deviation", () => {
    const single = change(makePose(), { wristBend: 70 });
    expect(shapeHand(single).joints.wristBend).toBe(70);
    const combined = change(single, { wristTwist: 85, wristSide: 30 });
    const safer = shapeHand(combined);
    expect(safer.joints.wristBend).toBeLessThan(60);
    expect(safer.joints.wristSide).toBeLessThan(27);
    expect(safer.joints.wristTwist).toBeLessThan(75);
    expect(readPose(safer)).toEqual(safer);
    expect(shapeHand({ ...combined, anatomical: undefined }).joints).toEqual(combined.joints);
  });
  it("closes the smaller fingers first in a loose grip and preserves the wrist pose", () => {
    const hand = change(makePose(), { wristBend: 32 });
    const grip = curlHand(hand, 50);
    expect(grip.joints.littleBend).toBeGreaterThan(grip.joints.ringBend);
    expect(grip.joints.ringBend).toBeGreaterThan(grip.joints.indexBend);
    expect(grip.joints.wristBend).toBe(32);
    expect(curlHand(hand, 100).joints.littleBend).toBe(96);
    expect(curlHand(hand, 0).joints.indexBend).toBe(0);
  });
  it("offers distinct, editable gestures with believable hand and foot positions", () => {
    const find = (title: string) =>
      makePose(
        "body",
        presets.body.findIndex((p) => p.title === title),
      );
    const gestures = [
      "Walking",
      "Running",
      "Sitting at a desk",
      "Holding a phone",
      "Crossed arms",
      "Kneeling",
      "Reach toward camera",
      "Surprised",
      "Shy",
    ];
    expect(new Set(gestures.map((t) => JSON.stringify(find(t).joints))).size).toBe(gestures.length);
    expect(at(find("Crossed arms"), "rightArm", "Wrist")[0]).toBeGreaterThan(0);
    expect(at(find("Crossed arms"), "leftArm", "Wrist")[0]).toBeLessThan(0);
    expect(at(find("Reach toward camera"), "rightArm", "Wrist")[2]).toBeGreaterThan(1.9);
    expect(at(find("Holding a phone"), "rightArm", "Wrist")[1]).toBeLessThan(-1.15);
    expect(at(find("Kneeling"), "leftLeg", "Ankle")[2]).toBeLessThan(-1);
    expect(at(find("Surprised"), "leftArm", "Wrist")[1]).toBeLessThan(-1.8);
  });
  it("keeps desk wrists clear of the lap and the raised knee clear of the hand", () => {
    const desk = makePose(
      "body",
      presets.body.findIndex((p) => p.title === "Sitting at a desk"),
    );
    for (const side of sides) expect(at(desk, side + "Arm", "Wrist")[1]).toBeLessThan(-0.48);
    const kneel = makePose(
      "body",
      presets.body.findIndex((p) => p.title === "Kneeling"),
    );
    expect(at(kneel, "rightArm", "Wrist")[1]).toBeLessThan(-0.4);
    const reach = makePose(
      "body",
      presets.body.findIndex((p) => p.title === "Reach toward camera"),
    );
    expect(reach.perspective).toBeGreaterThan(70);
  });
  it("places two distinct editable bodies in a high five with their hands meeting", () => {
    expect(interactions.length).toBeGreaterThanOrEqual(2);
    const pair = interaction(interactions.find((i) => i.title === "High five")!);
    const contact = pair.map(({ pose, x, y, w }) => {
      expect(readPose(pose)).toEqual(pose);
      const c = camera(rig(pose), pose);
      const [u, v] = project(c, at(pose, "leftHand", "Hand"));
      return [x + u * w, y + v * w];
    });
    expect(pair[0].x).toBeLessThan(pair[1].x);
    expect(pair[0].pose).not.toEqual(pair[1].pose);
    expect(Math.abs(contact[0][0] - contact[1][0])).toBeLessThan(0.06);
    expect(Math.abs(contact[0][1] - contact[1][1])).toBeLessThan(0.04);
  });
});
