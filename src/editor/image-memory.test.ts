import { afterEach, expect, test, vi } from "vitest";
import type { Platform } from "../platform/platform";
import { AssetStore } from "./assets";

function setup(mobile = true) {
  vi.useFakeTimers();
  const readAsset = vi.fn(async () => new Uint8Array([1, 2, 3]));
  const images: { width: number; height: number; close: ReturnType<typeof vi.fn> }[] = [];
  const decode = vi.fn(async (_: unknown, options?: ImageBitmapOptions) => {
    const image = {width: options?.resizeWidth ?? 4096, height: options?.resizeHeight ?? 2048, close: vi.fn()};
    images.push(image);
    return image;
  });
  vi.stubGlobal("createImageBitmap", decode);
  const store = new AssetStore({mobile, readAsset} as unknown as Platform);
  const name = "photo.png";
  const render = (...sizes: number[]) => {
    store.trim(new Set([name]));
    for (const size of sizes) store.bitmap(name, size);
  };
  const loaded = () => new Promise<void>(resolve => store.onLoaded(() => resolve()));
  return {store, name, render, images, loaded, readAsset, decode};
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test.each([[true, 1024], [false, 1536]] as const)("reuses the visible preview after a large zoom settles (mobile %s)", async (mobile, width) => {
  const {store, name, render, loaded, readAsset, decode} = setup(mobile);
  await store.preview([name], () => true);
  const small = store.bitmap(name)!;
  expect(small.width).toBe(width);
  const ready = loaded();
  render(2400);
  await ready;
  const original = store.bitmap(name)!;
  expect(original.width).toBe(4096);
  render(500);
  await vi.advanceTimersByTimeAsync(3500);
  expect(store.bitmap(name)).toBe(small);
  expect(original.close).toHaveBeenCalledOnce();
  expect(small.close).not.toHaveBeenCalled();
  expect(readAsset).toHaveBeenCalledTimes(2);
  expect(decode).toHaveBeenCalledTimes(3);
  await store.whenLoaded([name]);
  expect(store.bitmap(name)?.width).toBe(4096);
  store.retain([]);
  expect(small.close).toHaveBeenCalledOnce();
});

test("one enlarged copy keeps its original through a quick reversal or when shared with smaller copies", async () => {
  const {store, name, render, readAsset} = setup();
  await store.whenLoaded([name]);
  const original = store.bitmap(name);
  render(200);
  await vi.advanceTimersByTimeAsync(400);
  render(3400, 200);
  await vi.advanceTimersByTimeAsync(3600);
  render(200, 3400);
  await vi.advanceTimersByTimeAsync(3600);
  expect(store.bitmap(name)).toBe(original);
  expect(readAsset).toHaveBeenCalledOnce();
  render(360);
  await vi.advanceTimersByTimeAsync(3600);
  expect(store.bitmap(name)?.width).toBe(1024);
  expect(original!.close).toHaveBeenCalledOnce();
  expect(readAsset).toHaveBeenCalledOnce();
});

test("a dialog holds full pixels until it closes, then idle preview reduction resumes", async () => {
  const {store, name, render} = setup();
  let open = true;
  store.originalsInUse = () => open;
  await store.whenLoaded([name]);
  const original = store.bitmap(name)!;
  render(480);
  await vi.advanceTimersByTimeAsync(4200);
  expect(original.close).not.toHaveBeenCalled();
  open = false;
  await vi.advanceTimersByTimeAsync(3600);
  expect(store.bitmap(name)?.width).toBe(1024);
  expect(original.close).toHaveBeenCalledOnce();
});

test("switching boards while reducing a full photo closes both old bitmaps without replacing the new board", async () => {
  const {store, name, render, images, decode} = setup();
  await store.whenLoaded([name]);
  const original = store.bitmap(name)!;
  const preview = { width: 1024, height: 512, close: vi.fn() };
  let finish!: () => void;
  decode.mockImplementationOnce(() => new Promise(resolve => { finish = () => resolve(preview); }));
  render(350);
  await vi.advanceTimersByTimeAsync(3000);
  expect(finish).toBeTypeOf("function");
  store.retain([]);
  expect(original.close).toHaveBeenCalledOnce();
  await store.whenLoaded([name]);
  finish();
  await vi.advanceTimersByTimeAsync(2000);
  expect(preview.close).toHaveBeenCalledOnce();
  expect(store.bitmap(name)).toBe(images.at(-1));
  expect(store.bitmap(name)?.width).toBe(4096);
});

test("an unsupported resize keeps the original without retrying every paint", async () => {
  const {store, name, render, decode} = setup();
  await store.whenLoaded([name]);
  const original = store.bitmap(name)!;
  decode.mockRejectedValue(new Error("resize unsupported"));
  for (let i = 0; i < 3; i++) {
    render(400);
    await vi.advanceTimersByTimeAsync(3500);
  }
  expect(store.bitmap(name)).toBe(original);
  expect(original.close).not.toHaveBeenCalled();
  expect(decode).toHaveBeenCalledTimes(2);
  expect(store.isMissing(name)).toBe(false);
});

test("a renewed zoom discards the pending reduction instead of closing the enlarged copy", async () => {
  const {store, name, render, decode} = setup();
  await store.whenLoaded([name]);
  const original = store.bitmap(name)!;
  const preview = {width: 1024, height: 512, close: vi.fn()};
  let finish!: () => void;
  decode.mockImplementationOnce(() => new Promise(resolve => { finish = () => resolve(preview); }));
  render(200);
  await vi.advanceTimersByTimeAsync(1800);
  render(3600);
  finish();
  await vi.advanceTimersByTimeAsync(3200);
  expect(preview.close).toHaveBeenCalledOnce();
  expect(store.bitmap(name)).toBe(original);
  expect(original.close).not.toHaveBeenCalled();
});

test("a missing original retires the last preview and preserves the missing-picture state", async () => {
  const {store, name, render, readAsset, loaded} = setup();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  await store.preview([name], () => true);
  const previous = store.bitmap(name)!;
  readAsset.mockRejectedValueOnce(new Error("missing"));
  const done = loaded();
  render(3000);
  await done;
  render(300);
  await vi.advanceTimersByTimeAsync(2000);
  expect(store.isMissing(name)).toBe(true);
  expect(store.bitmap(name)).toBeNull();
  store.retain([]);
  expect(previous.close).toHaveBeenCalledOnce();
});
