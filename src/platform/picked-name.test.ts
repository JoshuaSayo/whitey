import { expect, it, vi } from "vitest";
import { pickedName } from "./picked-name";

it("keeps renamed and duplicate provider names and tolerates missing metadata", async () => {
  for (const name of ["Fuji.whitey", "雪 (1).whitey", "Chapter 2"])
    expect(await pickedName(Promise.resolve({ name }), "default")).toBe(name);
  for (const name of [" ", undefined, "/private/title"])
    expect(await pickedName(Promise.resolve({ name }), "default")).toBe("default");
  expect(await pickedName(Promise.reject(Error("revoked")), "default")).toBe("default");
  vi.useFakeTimers();
  try {
    const result = pickedName(new Promise(() => {}), "default");
    await vi.advanceTimersByTimeAsync(1500);
    expect(await result).toBe("default");
  } finally {
    vi.useRealTimers();
  }
});
