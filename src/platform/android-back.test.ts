import { afterEach, expect, it, vi } from "vitest";
import { TauriPlatform } from "./tauri";

const listen = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/app", () => ({ onBackButtonPress: listen }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  listen.mockReset();
});

it("Android sends Back to the focused view even when the WebView says it has no history", async () => {
  vi.stubGlobal("navigator", { userAgent: "Android" });
  const unregister = vi.fn().mockResolvedValue(undefined);
  listen.mockResolvedValue({ unregister });
  const handle = vi.fn();
  const stop = new TauriPlatform().onHardwareBack(handle);
  await Promise.resolve();
  const press = listen.mock.calls[0][0];
  press({ canGoBack: true });
  press({ canGoBack: false });
  expect(handle).toHaveBeenCalledTimes(2);
  stop();
  press({ canGoBack: true });
  expect(handle).toHaveBeenCalledTimes(2);
  await vi.waitFor(() => expect(unregister).toHaveBeenCalledOnce());
});

it("leaving before Android registers its callback removes the late listener", async () => {
  vi.stubGlobal("navigator", { userAgent: "Android" });
  const unregister = vi.fn().mockResolvedValue(undefined);
  let finish!: (token: { unregister: () => Promise<void> }) => void;
  listen.mockReturnValue(new Promise(resolve => { finish = resolve; }));
  const handle = vi.fn();
  const stop = new TauriPlatform().onHardwareBack(handle);
  stop();
  finish({ unregister });
  await vi.waitFor(() => expect(unregister).toHaveBeenCalledOnce());
  listen.mock.calls[0][0]({ canGoBack: false });
  expect(handle).not.toHaveBeenCalled();
});

it("a failed native registration leaves no callback behind", async () => {
  vi.stubGlobal("navigator", { userAgent: "Android" });
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  listen.mockRejectedValue(new Error("No Android listener"));
  const stop = new TauriPlatform().onHardwareBack(vi.fn());
  await vi.waitFor(() => expect(warn).toHaveBeenCalledOnce());
  stop();
});

it("desktop windows keep their normal navigation", () => {
  vi.stubGlobal("navigator", { userAgent: "Windows" });
  const stop = new TauriPlatform().onHardwareBack(vi.fn());
  stop();
  expect(listen).not.toHaveBeenCalled();
});
