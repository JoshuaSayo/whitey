import { afterEach, expect, test, vi } from "vitest";
import { imageTarget } from "./clipboard";

afterEach(() => vi.unstubAllGlobals());

test("no mobile bridge means Save PNG even if a clipboard is available", () => {
  vi.stubGlobal("window", {});
  vi.stubGlobal("navigator", { clipboard: { write: () => {} } });
  vi.stubGlobal("ClipboardItem", class {});
  expect(imageTarget?.(true)).toBeNull();
});

test("a desktop write is requested during the click and carries only PNG bytes", async () => {
  let captured: Record<string, Promise<Blob>> | undefined;
  vi.stubGlobal("ClipboardItem", class {
    constructor(readonly content: Record<string, Promise<Blob>>) {}
  });
  vi.stubGlobal("navigator", {
    clipboard: { write: async ([item]: { content: typeof captured }[]) => { captured = item.content; } },
  });
  const copy = imageTarget?.(false);
  expect(copy).toBeTypeOf("function");
  const payload = new Uint8Array([5, 137, 80, 78, 71, 6]).subarray(1, 5);
  const done = copy!(async () => payload);
  expect(Object.keys(captured!)).toEqual(["image/png"]);
  await done;
  const blob = await captured!["image/png"];
  expect(blob.type).toBe("image/png");
  expect([...new Uint8Array(await blob.arrayBuffer())]).toEqual([137, 80, 78, 71]);
});

test("Android receives bounded pieces in order and only opens the chooser on the last piece", async () => {
  const image = Uint8Array.from({ length: 220_003 }, (_, i) => i % 251);
  const parts: string[] = [];
  let opened = false;
  vi.stubGlobal("window", { WhiteyShare: {
    chooserState() { return opened ? "opened" : "error"; },
    appendPng(data: string, first: boolean, last: boolean) {
      expect(opened).toBe(false);
      expect(first).toBe(parts.length === 0);
      expect(data.length).toBeLessThanOrEqual(128 * 1024);
      parts.push(atob(data));
      opened = last;
      return true;
    },
  } });
  const share = imageTarget?.(true);
  expect(share).toBeTypeOf("function");
  expect(opened).toBe(false);
  await share!(async () => image);
  expect(opened).toBe(true);
  expect(Buffer.from(parts.join(""), "latin1").equals(image)).toBe(true);
});

test("a failed chunk stops the send so the dialog can offer Save PNG", async () => {
  let calls = 0;
  vi.stubGlobal("window", { WhiteyShare: {
    chooserState() { return "opened"; },
    appendPng() { calls++; return false; },
  } });
  const share = imageTarget?.(true);
  expect(share).toBeTypeOf("function");
  await expect(share!(async () => new Uint8Array(220_003))).rejects.toThrow();
  expect(calls).toBe(1);
});

test("an oversized Android PNG never enters the bridge", async () => {
  let started = false;
  vi.stubGlobal("window", { WhiteyShare: {
    chooserState() { return "opened"; },
    appendPng() { started = true; return true; },
  } });
  const share = imageTarget?.(true);
  expect(share).toBeTypeOf("function");
  await expect(share!(async () => new Uint8Array(24 * 1024 * 1024 + 1))).rejects.toThrow();
  expect(started).toBe(false);
});

test("a failed UI-thread chooser launch returns control to the Save PNG fallback", async () => {
  let starting = true;
  vi.stubGlobal("window", { WhiteyShare: {
    appendPng() { return true; },
    chooserState() {
      if (!starting) return "error";
      starting = false;
      return "starting";
    },
  } });
  const share = imageTarget(true);
  await expect(share!(async () => new Uint8Array(18))).rejects.toThrow();
});
