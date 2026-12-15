import { afterEach, expect, test, vi } from "vitest";
import { AssetStore } from "./assets";
import type { Platform } from "../platform/platform";

function fixture() {
  const images: {width: number; height: number; close: ReturnType<typeof vi.fn>}[] = [];
  vi.stubGlobal("createImageBitmap", vi.fn(async (_: unknown, o?: ImageBitmapOptions) => {
    const image = { width: o?.resizeWidth ?? 4096, height: o?.resizeHeight ?? 2048, close: vi.fn() };
    images.push(image);
    return image;
  }));
  const readAsset = vi.fn(async () => new Uint8Array([1,2,3]));
  const store = new AssetStore({readAsset, mobile:true} as unknown as Platform);
  return { images, store, readAsset };
}

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

test("phone previews release source pixels and upgrade to originals on export", async () => {
  const {store, images, readAsset} = fixture();
  const done = new Promise<void>(r=>store.onLoaded(()=>r()));
  expect(store.bitmap("photo.png")).toBeNull();
  await done;
  expect(store.bitmap("photo.png")).toMatchObject({width:1024,height:512});
  expect(images[0].close).toHaveBeenCalledOnce();
  await store.whenLoaded(["photo.png"]);
  expect(store.bitmap("photo.png")?.width).toBe(4096);
  expect(images[1].close).toHaveBeenCalledOnce();
  expect(readAsset).toHaveBeenCalledTimes(2);
});

test("export while loading gets original resolution and old buffers are evicted first", async () => {
  vi.useFakeTimers();
  const {store, images} = fixture();
  store.bitmap("a.png");
  await store.whenLoaded(["a.png","b.png","c.png"]);
  vi.advanceTimersByTime(3000);
  store.trim(new Set(["a.png"]));
  expect(store.bitmap("a.png")?.width).toBe(4096);
  expect(images.filter(i=>i.close.mock.calls.length)).toHaveLength(1);
  expect(images[0].close).not.toHaveBeenCalled();
  store.retain([]);
  for (const image of images) expect(image.close).toHaveBeenCalledOnce();
});
