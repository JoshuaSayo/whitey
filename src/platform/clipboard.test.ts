import { afterEach, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { omittedClipboardPng } from "./clipboard";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

const empty = { types: [], files: [], items: [] };
const paste = (changes: object = {}) =>
  ({ type: "paste", isTrusted: true, clipboardData: empty, ...changes }) as unknown as ClipboardEvent;

it("asks GTK only on a real Linux paste that exposed no data", async () => {
  vi.stubEnv("TAURI_ENV_PLATFORM", "linux");
  const bytes = new Uint8Array([137, 80, 78, 71]).buffer;
  vi.mocked(invoke).mockResolvedValueOnce(bytes).mockResolvedValueOnce(new ArrayBuffer(0));
  const png = await omittedClipboardPng(paste());
  expect(invoke).toHaveBeenCalledWith("read_pasted_png");
  expect(png?.type).toBe("image/png");
  expect(await png?.arrayBuffer()).toEqual(bytes);
  expect(await omittedClipboardPng(paste())).toBeNull();
});

it("leaves text, files, drops and untrusted events alone", () => {
  vi.stubEnv("TAURI_ENV_PLATFORM", "linux");
  for (const event of [
    paste({ isTrusted: false }),
    paste({ type: "drop" }),
    paste({ clipboardData: null }),
    paste({ clipboardData: { ...empty, types: ["text/plain"] } }),
    paste({ clipboardData: { ...empty, files: [{}] } }),
    paste({ clipboardData: { ...empty, items: [{}] } }),
  ]) expect(omittedClipboardPng(event)).toBeUndefined();
  for (const platform of ["windows", "android", ""]) {
    vi.stubEnv("TAURI_ENV_PLATFORM", platform);
    expect(omittedClipboardPng(paste())).toBeUndefined();
  }
  expect(invoke).not.toHaveBeenCalled();
});
