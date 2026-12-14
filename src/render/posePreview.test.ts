import { it, expect } from "vitest";
import { makePose, attachHand } from "../model/pose";
import { previewRig } from "./pose";
it("reuses the anatomical surface during orbit and rebuilds it for changes to fingers, side or shape", () => {
  const body = makePose("body");
  const original = previewRig(body);
  expect(previewRig({ ...body, yaw: 56, zoom: 168 }, original).model).toBe(original.model);
  for (const next of [
    attachHand(body, "right", makePose("hand", 4)),
    { ...body, left: true },
    { ...body, joints: { ...body.joints, headNod: 25 } },
    { ...body, detail: { ...body.detail, mixFine: 50 } },
    { ...body, anatomical: undefined },
  ])
    expect(previewRig(next, original).model).not.toBe(original.model);
});
