import { expect, it, vi } from "vitest";
import { save } from "@tauri-apps/plugin-dialog";
import { TauriPlatform } from "./tauri";

vi.mock("@tauri-apps/plugin-dialog", () => ({ save: vi.fn(async () => null) }));

const filters = async (mobile: boolean, run: (p: TauriPlatform) => Promise<unknown>) => {
  const platform = new TauriPlatform();
  Object.defineProperty(platform, "mobile", { value: mobile });
  await run(platform);
  return vi.mocked(save).mock.lastCall![0]!.filters!.flatMap((f) => f.extensions);
};

it.each([
  ["a copy", (p: TauriPlatform) => p.saveBoardFileAs("{}"), "whitey"],
  ["a backup", (p: TauriPlatform) => p.saveArchive("b.whiteybackup", "{}", []), "whiteybackup"],
])("gives Android one real file type for %s, so Google Drive is offered", async (_what, run, ext) => {
  expect(await filters(true, run)).toEqual(["application/octet-stream"]);
  expect(await filters(false, run)).toEqual([ext]);
});
