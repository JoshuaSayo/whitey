import { test, expect, type Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
const note = {
  id: "n",
  type: "note",
  x: 100,
  y: 130,
  w: 165,
  h: 120,
  fontSize: 18,
  color: "#ffd960",
  text: "Keep me",
};
const doc = (items: object[]) => ({ format: "whitey", version: 27, items, view: { x: 0, y: 0, zoom: 1 } });
const picture = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);
const font = readFileSync("e2e/fixtures/test-font.ttf");
const hash = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const name = hash(picture) + ".png",
  fontName = hash(font) + ".ttf";
const button = (p: Page, label: string) => p.getByRole("button", { name: label, exact: true });
const status = (p: Page) => p.locator(".handoff [role=status]");
async function start(p: Page, items: object[], mobile = false) {
  await p.addInitScript(
    ({ board, mobile }) => {
      if (sessionStorage.seed) return;
      sessionStorage.seed = "1";
      localStorage.setItem("whitey.workspace", JSON.stringify(board));
      localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
      if (mobile) localStorage.setItem("whitey.e2e.mobile", "1");
    },
    { board: doc(items), mobile },
  );
  await p.goto("/");
  await p.waitForFunction(() => !!(window as any).whitey?.editor?.items.length);
}
async function show(p: Page) {
  await button(p, "Menu").click();
  await p.locator(".main-menu").getByText("Boards & backups", { exact: true }).click();
  await p.locator(".main-menu").getByText("Device handoff", { exact: true }).click();
  await expect(p.locator(".handoff")).toBeVisible();
}
async function pick(p: Page, name: string, buffer: Buffer) {
  const fc = p.waitForEvent("filechooser");
  await button(p, "Choose a file").click();
  await (await fc).setFiles({ name, mimeType: "application/json", buffer });
}
test("checked handoff in a clean second device keeps images, fonts and editable items and leaves the original safe", async ({
  page: p,
  browser,
}) => {
  await start(p, [
    { ...note, photo: name, jump: { kind: "spot", id: "stop", board: "other" } },
    { ...note, id: "h", text: "Private", hidden: true, edge: "left" },
    { ...note, id: "s", type: "text", font: fontName, fontName: "Blocks", text: "A train" },
  ]);
  await p.evaluate(
    async ({ name, fontName, picture, font }) => {
      const a = (window as any).whitey;
      await a.platform.saveAsset(name, new Uint8Array(picture));
      await a.platform.saveFont(fontName, new Uint8Array(font));
    },
    { name, fontName, picture: [...picture], font: [...font] },
  );
  await show(p);
  await expect(p.getByRole("checkbox")).not.toBeChecked();
  const file = p.waitForEvent("download");
  await button(p, "Save a handoff").click();
  const down = await file;
  const bytes = readFileSync(await down.path()),
    copy = JSON.parse(bytes.toString());
  await expect(p.locator(".handoff")).toContainText("Download started");
  const code = await p.locator(".handoff-receipt strong").innerText();
  expect(code.replaceAll("-", "").toLowerCase()).toBe(hash(bytes).slice(0, 12));
  expect(down.suggestedFilename()).toContain(code);
  expect(copy.items).toHaveLength(2);
  expect(copy.items[0].jump).toBeUndefined();
  expect(bytes.toString()).not.toContain("Private");
  expect(copy.assets[name]).toBe(picture.toString("base64"));
  expect(copy.fonts[fontName]).toBe(font.toString("base64"));
  const receiver = await browser.newPage({ viewport: { width: 320, height: 600 }, hasTouch: true });
  try {
    await start(receiver, [{ ...note, text: "Original board" }], true);
    await show(receiver);
    await button(receiver, "To here").click();
    await pick(receiver, down.suggestedFilename(), bytes);
    await expect(receiver.locator(".handoff-receipt strong")).toHaveText(code);
    for (const [width, height] of [
      [320, 600],
      [640, 320],
    ]) {
      await receiver.setViewportSize({ width, height });
      await expect(button(receiver, "Open in new tab")).toBeInViewport();
      expect(await receiver.locator(".handoff").evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    }
    await button(receiver, "Open in new tab").click();
    await expect(receiver.locator(".handoff")).toBeHidden();
    await expect.poll(() => receiver.evaluate(() => (window as any).whitey.editor.items.length)).toBe(2);
    await receiver.reload();
    await receiver.waitForFunction(() => (window as any).whitey?.editor?.items.length === 2);
    const result = await receiver.evaluate(
      async ({ name, fontName }) => {
        const a = (window as any).whitey;
        return [
          a.tabs.tabs.length,
          a.editor.items[0].text,
          [...(await a.platform.readAsset(name))],
          [...(await a.platform.readFont(fontName))],
          JSON.parse(localStorage.getItem("whitey.workspace")!).items[0].text,
        ];
      },
      { name, fontName },
    );
    expect(result).toEqual([2, "Keep me", [...picture], [...font], "Original board"]);
  } finally {
    await receiver.close();
  }
});
test("a wrong code, missing embedding, broken items and damaged assets cannot create a tab", async ({ page: p }) => {
  await start(p, [note]);
  await show(p);
  await button(p, "To here").click();
  for (const [f, data, problem] of [
    ["Trip - Whitey 0000-0000-0000.whitey", doc([note]), "code does not match"],
    ["Trip.whitey", doc([{ ...note, photo: name }]), "missing a picture"],
    ["Trip.whitey", doc([note, note]), "damaged"],
    ["Trip.whitey", { ...doc([{ ...note, photo: name }]), assets: { [name]: "AQID" } }, "failed its file check"],
  ] as const) {
    await pick(p, f, Buffer.from(JSON.stringify(data)));
    await expect(status(p)).toContainText(problem);
    expect(await p.evaluate(() => (window as any).whitey.tabs.tabs.length)).toBe(1);
  }
  await button(p, "Close").click();
  const chooser = p.waitForEvent("filechooser");
  await p.evaluate(() => {
    void (window as any).whitey.openBoard();
  });
  await (
    await chooser
  ).setFiles({
    name: "Trip - Whitey 1234-5678-90AB.whitey",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(doc([note]))),
  });
  await expect(status(p)).toContainText("code does not match");
});
test("missing files stop a handoff before saving and require consent for a normal copy", async ({ page: p }) => {
  await start(p, [{ ...note, photo: name }]);
  await show(p);
  await button(p, "Save a handoff").click();
  await expect(status(p)).toContainText("picture is missing");
  await button(p, "Close").click();
  await p.evaluate(() => {
    void (window as any).whitey.saveCopy();
  });
  await expect(button(p, "Save incomplete copy")).toBeVisible();
  await button(p, "Cancel").click();
  expect(await p.evaluate(() => localStorage.getItem("whitey.files"))).toBeNull();
});
test("cancel, stale snapshot and failed readback never claim a verified copy", async ({ page: p }) => {
  await start(p, [note, { ...note, id: "h", hidden: true }]);
  await show(p);
  await p.getByRole("checkbox").check();
  await expect(p.locator(".handoff-board")).toContainText("2 items");
  await p.evaluate(() => {
    (window as any).whitey.platform.saveBoardFileAs = async () => null;
  });
  await button(p, "Save a handoff").click();
  await expect(status(p)).toContainText("cancelled");
  await p.evaluate(() => {
    const a = (window as any).whitey;
    a.platform.saveBoardFileAs = async () => ({ name: "Test.whitey", path: "test" });
    a.platform.readBoardFile = async () => "{}";
  });
  await button(p, "Save a handoff").click();
  await expect(status(p)).toContainText("differs");
  await p.evaluate(() => {
    const ed = (window as any).whitey.editor;
    ed.commit([], "Clear");
  });
  await button(p, "Save a handoff").click();
  await expect(status(p)).toContainText("changed");
  expect(await p.evaluate(() => (window as any).whitey.recentFiles().length)).toBe(0);
});

test("a damaged destination cannot silently accept a copy and a write-only destination asks for comparison", async ({
  page: p,
}) => {
  await start(p, [note]);
  await show(p);
  await button(p, "To here").click();
  await pick(
    p,
    "Safe.whitey",
    Buffer.from(
      JSON.stringify({ ...doc([{ ...note, photo: name }]), assets: { [name]: picture.toString("base64") } }),
    ),
  );
  await p.evaluate(() => {
    const a = (window as any).whitey;
    a.platform.readAsset = async () => new Uint8Array([9]);
  });
  await button(p, "Open in new tab").click();
  await expect(status(p)).toContainText("could not be verified on this device");
  expect(await p.evaluate(() => (window as any).whitey.tabs.tabs.length)).toBe(1);
  await button(p, "From here").click();
  await p.evaluate(() => {
    const a = (window as any).whitey;
    a.platform.saveBoardFileAs = async () => ({ name: "Test.whitey", path: "test" });
    a.platform.readBoardFile = async () => {
      throw Error("write only");
    };
  });
  await button(p, "Save a handoff").click();
  await expect(p.locator(".handoff")).toContainText("check on arrival");
});
