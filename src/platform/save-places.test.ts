import { expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";
import { TauriPlatform } from "./tauri";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => ({})) }));
vi.mock("@tauri-apps/plugin-dialog", () => ({ save: vi.fn(async () => null) }));

const filters = async (mobile: boolean, run: (p: TauriPlatform) => Promise<unknown>) => {
  const platform = new TauriPlatform();
  Object.defineProperty(platform, "mobile", { value: mobile });
  await run(platform);
  return vi.mocked(save).mock.lastCall![0]!.filters!.flatMap((f) => f.extensions);
};

it.each([
  ["a copy", (p: TauriPlatform) => p.saveBoardFileAs("{}"), "whitey", "application/octet-stream"],
  ["a font", (p: TauriPlatform) => p.saveExportFile("Mine.ttf", new Uint8Array(1), "ttf"), "ttf", "font/ttf"],
  ["a backup", (p: TauriPlatform) => p.saveArchive("b.whiteybackup", "{}", [], "{}"), "whiteybackup", "application/octet-stream"],
])("gives Android one real file type for %s, so Google Drive is offered", async (_what, run, ext, type) => {
  expect(await filters(true, run)).toEqual([type]);
  expect(await filters(false, run)).toEqual([ext]);
});

it("saves copies and exports on Android with Whitey's own writer, which finishes files in Google Drive", async () => {
  const platform = new TauriPlatform();
  Object.defineProperty(platform, "mobile", { value: true });
  const path = "content://drive/document/7";
  vi.mocked(save).mockResolvedValue(path);
  await platform.saveBoardFileAs("{}", "Plan.whitey");
  expect(invoke).toHaveBeenCalledWith("write_board_file", { path, json: "{}" });
  const bytes = new Uint8Array([1]);
  expect(await platform.saveExportFile("Plan.png", bytes, "png")).toBe("Plan.png");
  expect(invoke).toHaveBeenCalledWith("write_export_file", bytes, { headers: { "x-path": encodeURIComponent(path) } });
});
