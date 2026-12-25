import { expect, it } from "vitest";
import { topicsFor } from "./manual";

it("gives Linux users the right backup, handwriting and update instructions", () => {
  const topics = topicsFor(false, true);
  const get = (id: string) => topics.find(t => t.id === id);
  expect(get("startup")).toBeUndefined();
  expect(get("updates")?.actions ?? []).toEqual([]);
  expect(get("updates")?.steps.join(" ")).toContain("flatpak update");
  expect(get("saving")?.steps.join(" ")).toContain("Save a copy");
  expect(get("ink-text")?.steps.join(" ")).toContain("type");
  expect(topics.flatMap(t => t.steps).join(" ")).not.toMatch(/Windows|Documents > Whitey/);
  expect(topicsFor(false).find(t => t.id === "updates")?.actions?.[0].label).toBe("Check for updates");
  expect(topicsFor(true).find(t => t.id === "startup")).toBeUndefined();
});
