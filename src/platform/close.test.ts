import { expect, it, vi } from "vitest";
import { TauriPlatform } from "./tauri";

type Request = (event: { preventDefault(): void }) => Promise<void>;
const listen = vi.hoisted(() => vi.fn<(callback: Request) => Promise<void>>());
const resized = vi.hoisted(() => vi.fn<(callback: (event: { payload: { width: number; height: number } }) => void) => Promise<void>>());
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: () => ({ onCloseRequested: listen, onResized: resized }) }));

function register(flush: () => Promise<boolean>) {
  listen.mockClear();
  new TauriPlatform().onCloseRequested(flush);
  return listen.mock.calls[0][0];
}

it("cancels desktop close on a failed write, but allows a successful retry", async () => {
  const close = register(vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true));
  const preventDefault = vi.fn();
  await close({ preventDefault });
  expect(preventDefault).toHaveBeenCalledOnce();
  await close({ preventDefault });
  expect(preventDefault).toHaveBeenCalledOnce();
});

it("a second click cannot dismiss a pending close decision", async () => {
  let finish!: (safe: boolean) => void;
  const wait = new Promise<boolean>(resolve => { finish = resolve; });
  const flush = vi.fn(() => wait);
  const close = register(flush);
  const preventDefault = vi.fn();
  const first = close({ preventDefault });
  const second = close({ preventDefault });
  finish(false);
  await Promise.all([first, second]);
  expect(flush).toHaveBeenCalledOnce();
  expect(preventDefault).toHaveBeenCalledTimes(2);
});

it("Linux leaves updates to its package and hides the Windows startup option", () => {
  vi.stubEnv("TAURI_ENV_PLATFORM", "linux");
  try {
    const linux = new TauriPlatform();
    expect(linux.canAutoUpdate()).toBe(false);
    expect(linux.canAutostart()).toBe(false);
  } finally {
    vi.unstubAllEnvs();
  }
});

it("tells when the window is minimized, which Windows reports as a size of 0 by 0", () => {
  resized.mockResolvedValue();
  const seen: boolean[] = [];
  new TauriPlatform().onMinimized((minimized) => seen.push(minimized));
  const resize = resized.mock.calls[0][0];
  resize({ payload: { width: 0, height: 0 } });
  resize({ payload: { width: 1280, height: 800 } });
  expect(seen).toEqual([true, false]);
});
