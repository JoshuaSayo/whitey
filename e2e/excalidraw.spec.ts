import { expect, test, type Page } from "@playwright/test";
import type { Editor } from "../src/editor/editor";
import { drawing, library } from "./fixtures/excalidraw";

declare const window: Window & { hacked?: number; whitey: { editor: Editor; openBoard(): Promise<void>; comics(page: string): void } };

async function start(page: Page, mobile = false) {
  await page.addInitScript((mobile) => {
    if (mobile) localStorage.setItem("whitey.e2e.mobile", "1");
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
  }, mobile);
  await page.goto("/");
  await expect.poll(() => page.evaluate(() => !!window.whitey?.editor)).toBe(true);
}
const file = (name: string, raw: unknown) => ({ name, mimeType: "application/octet-stream", buffer: Buffer.from(typeof raw === "string" ? raw : JSON.stringify(raw)) });
async function open(page: Page, name: string, raw: unknown) {
  const [picker] = await Promise.all([page.waitForEvent("filechooser"), page.evaluate(() => void window.whitey.openBoard())]);
  await picker.setFiles(file(name, raw));
}
const items = (page: Page) => page.evaluate(() => window.whitey.editor.items as any[]);
const pixel = (page: Page, x: number, y: number) => page.evaluate(([x, y]) => {
  const c = document.querySelector<HTMLCanvasElement>("#stage canvas")!, r = c.getBoundingClientRect(), k = c.width / r.width;
  return [...c.getContext("2d")!.getImageData((x - r.left) * k, (y - r.top) * k, 1, 1).data.slice(0, 3)];
}, [x, y]);

test("a drawing opens as a new board, says what is missing and changes nothing else", async ({ page }) => {
  await start(page);
  await open(page, "Train-scene.excalidraw", drawing);
  const dialog = page.locator("dialog[open]");
  await expect(dialog).toContainText("One picture is missing");
  await dialog.getByRole("button", { name: "OK" }).click();
  await expect(page.getByRole("tab", { name: "Train scene" })).toHaveAttribute("aria-selected", "true");
  expect((await items(page)).length).toBe(10);
  expect(await page.evaluate(() => window.hacked)).toBeUndefined();
  // The label's box is really yellow on the board.
  const at = await page.evaluate(() => {
    const ed = window.whitey.editor, s = ed.items.find((i) => i.type === "shape" && i.paint === "#ffec99") as any;
    return { x: (s.x1 + 30 - ed.view.x) * ed.view.zoom, y: (s.y1 + 55 - ed.view.y) * ed.view.zoom };
  });
  await expect.poll(() => pixel(page, at.x, at.y)).toEqual([255, 236, 153]);
  // It is a normal, saved board.
  await expect(page.locator(".save-state")).toHaveText(/Saved/);
  await page.reload();
  await expect.poll(async () => (await items(page)).length).toBe(10);
});

test("other files get a clear answer", async ({ page }) => {
  await start(page);
  for (const [name, raw] of [["notes.md", "# Shopping"], ["data.json", { a: 1 }]] as const) {
    await open(page, name, raw);
    await expect(page.locator(".toast-msg").last()).toContainText("isn’t a Whitey board or an Excalidraw drawing");
  }
  await open(page, "empty.excalidraw", { type: "excalidraw", elements: [] });
  await expect(page.locator(".toast-msg").last()).toContainText("nothing in that drawing");
  await expect(page.getByRole("tab")).toHaveCount(1);
});

test("dropping a drawing on the board opens it", async ({ page }) => {
  await start(page);
  await page.evaluate((json) => {
    const dt = new DataTransfer();
    dt.items.add(new File([json], "Drop.excalidraw"));
    document.getElementById("stage")!.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true, clientX: 400, clientY: 400 }));
  }, JSON.stringify({ ...drawing, elements: drawing.elements.slice(0, 5) }));
  await expect(page.getByRole("tab", { name: "Drop" })).toBeVisible();
  expect(await items(page)).toHaveLength(4);
});

for (const size of [{ width: 1280, height: 800 }, { width: 390, height: 780 }, { width: 740, height: 330 }]) {
  test(`a library goes to My Stuff once, as one group each (${size.width} wide)`, async ({ page }) => {
    await page.setViewportSize(size);
    await start(page, size.width < 1000);
    const add = async () => {
      await page.evaluate(() => window.whitey.comics("library"));
      const [picker] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "Add an Excalidraw library…" }).click()]);
      await picker.setFiles(file("tiny-things.excalidrawlib", library));
      return page.locator("dialog[open]");
    };
    let dialog = await add();
    await expect(dialog.locator(".library-part")).toHaveCount(3);
    await expect(dialog.locator("img[src^='data:']")).toHaveCount(3);
    // A sideways phone shows the title and the buttons without scrolling.
    await expect(dialog.locator("h2")).toBeInViewport({ ratio: 1 });
    await expect(dialog.getByRole("button", { name: "Add 3" })).toBeInViewport({ ratio: 1 });
    await dialog.getByRole("checkbox", { name: "Box" }).uncheck();
    await dialog.getByRole("button", { name: "Add 2" }).click();
    await expect(page.getByLabel("Filter by folder")).toHaveValue("Tiny things");
    await expect(page.locator(".place-entry")).toHaveCount(2);
    await expect(page.getByRole("button", { name: "Place Leaf" })).toBeInViewport();
    dialog = await add();
    await expect(dialog.getByRole("checkbox", { name: "Leaf" })).toBeDisabled();
    await expect(dialog.getByRole("button", { name: "Add 1" })).toBeVisible();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await page.getByRole("button", { name: "Place Leaf" }).click();
    await page.getByRole("button", { name: "Place copy" }).click();
    const placed = await items(page);
    expect(placed.map((i) => i.type)).toEqual(["shape", "stroke"]);
    expect(placed[0].groupId).toBeTruthy();
    expect(placed[0].groupId).toBe(placed[1].groupId);
  });
}

test("a shape can be filled with a color and emptied again", async ({ page }) => {
  await start(page);
  await page.evaluate(() => {
    const ed = window.whitey.editor;
    ed.setTool("lasso");
    ed.commit([{ id: "a", type: "shape", kind: "rect", x1: 300, y1: 300, x2: 460, y2: 400, color: "#2e7bd6", width: 3, fill: false }] as any, "Add", ["a"]);
  });
  const color = page.locator("[data-popover-owner=recolor]");
  await color.click();
  const fill = page.locator("[data-fill]").nth(3);
  const hex = await fill.getAttribute("data-fill");
  await fill.click();
  expect((await items(page))[0]).toMatchObject({ paint: hex, color: "#2e7bd6" });
  await color.click();
  await page.getByRole("button", { name: "No fill" }).click();
  expect((await items(page))[0]).not.toHaveProperty("paint");
  await page.keyboard.press("Control+z");
  expect((await items(page))[0].paint).toBe(hex);
});
