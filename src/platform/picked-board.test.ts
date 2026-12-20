import { expect, it, vi } from "vitest";
import { open } from "@tauri-apps/plugin-dialog";
import { TauriPlatform } from "./tauri";

vi.mock("@tauri-apps/plugin-dialog", () => ({ open: vi.fn() }));

it.each([
  ["/run/user/1000/doc/a14b/Plan: 100%20\\paper.whitey", "Plan: 100%20\\paper.whitey"],
  ["C:\\Work\\Budget %203.whitey", "Budget %203.whitey"],
])("shows a literal desktop filename for %s", async (path, name) => {
  const platform = new TauriPlatform();
  vi.mocked(open).mockResolvedValueOnce(path);
  vi.spyOn(platform, "readBoardFile").mockResolvedValue("{}");
  expect(await platform.openBoardFile()).toEqual({ path, name, json: "{}" });
});
