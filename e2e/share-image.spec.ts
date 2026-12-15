import { expect, test, type Page } from "@playwright/test";
import type { Editor } from "../src/editor/editor";

async function openBoard(page: Page, mobile = false) {
  await page.addInitScript(phone => {
    if (phone) localStorage.setItem("whitey.e2e.mobile", "1");
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true, export: { format: "pdf" } }));
    const rect = { type: "shape", kind: "rect", color: "#352e49", width: 2, fill: false };
    const ink = (id: string, y: number, end = 280) => ({
      type: "stroke", id, width: 10, pressure: false, color: "#ff0000", points: [150, y, 1, end, y, 1],
    });
    localStorage.setItem("whitey.workspace", JSON.stringify({
      format: "whitey", version: 14, view: { x: 0, y: 0, zoom: 1 }, meta: {},
      items: [
        { ...rect, id: "frame", frame: "Card", x1: 100, y1: 100, x2: 320, y2: 260 },
        { ...rect, id: "panel", frameId: "frame", panel: { radius: 0 }, x1: 130, y1: 140, x2: 230, y2: 240 },
        { ...ink("clipped", 170), panelId: "panel" },
        { ...ink("bleed", 200), panelId: "panel", bleed: true },
        { ...ink("private", 220, 500), frameId: "frame", hidden: true },
        ink("unrelated", 235, 500),
      ],
    }));
  }, mobile);
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText("Saved");
  await page.evaluate(id => {
    const ed: Editor = (window as any).whitey.editor;
    ed.setTool("lasso");
    ed.selectExact([id]);
  }, mobile ? "clipped" : "frame");
}

async function openImage(page: Page, mobile = false) {
  await page.locator("#contextbar").getByRole("button", { name: "Board tools" }).click();
  const name = mobile ? "Share as image" : "Copy as image";
  await page.getByRole("button", { name, exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name })).toBeVisible();
  await expect(dialog.locator("canvas")).toBeVisible();
  await expect(dialog.getByRole("radio", { name: "Whole board" })).toHaveCount(0);
  return dialog;
}

test("frame PNG honors clips, overflow, transparency, hidden art and editable copy", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: {
      async write([item]: ClipboardItem[]) {
        (window as any).image = await item.getType("image/png");
      },
    } });
  });
  await openBoard(page);
  const dialog = await openImage(page);
  await dialog.getByRole("radio", { name: "1×" }).click();
  await dialog.getByRole("radio", { name: "See-through" }).click();
  await expect(dialog.locator(".export-preview")).toHaveClass(/checker/);
  expect(await page.evaluate(() => !!(window as any).image)).toBe(false);
  await dialog.getByRole("button", { name: "Copy PNG" }).click();
  await expect(dialog).toBeHidden();
  const result = await page.evaluate(async () => {
    const png = await createImageBitmap((window as any).image);
    const c = document.createElement("canvas");
    c.width = png.width;
    c.height = png.height;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(png, 0, 0);
    png.close();
    // 32 units of padding and 2 of frame stroke bounds, starting at world (66,66).
    const alpha = (x: number, y: number) => ctx.getImageData(x - 66, y - 66, 1, 1).data[3];
    const dt = new DataTransfer();
    document.body.dispatchEvent(new ClipboardEvent("copy", { bubbles: true, cancelable: true, clipboardData: dt }));
    return {
      size: [c.width, c.height], clipped: [alpha(170, 170), alpha(260, 170)], bleed: alpha(260, 200),
      hidden: alpha(170, 220), unrelated: alpha(170, 235),
      clip: JSON.parse(dt.getData("application/x-whitey")).items[0].id,
    };
  });
  expect(result).toEqual({ size: [288, 228], clipped: [255, 0], bleed: 255, hidden: 0, unrelated: 0, clip: "frame" });
  await page.keyboard.press("Control+Shift+E");
  await expect(dialog.getByRole("radio", { name: "PDF" })).toHaveAttribute("aria-checked", "true");
});

test("denied copy leaves Save PNG available without writing a file automatically", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: {
      async write() { throw new DOMException("Clipboard denied", "NotAllowedError"); },
    } });
  });
  await openBoard(page);
  const dialog = await openImage(page);
  await dialog.getByRole("button", { name: "Copy PNG" }).click();
  await expect(dialog.locator(".export-status")).toContainText("Save PNG");
  expect(await page.evaluate(() => localStorage.getItem("whitey.e2e.lastExport"))).toBeNull();
  await dialog.getByRole("button", { name: "Save PNG" }).click();
  await expect(dialog).toBeHidden();
  const file = await page.evaluate(() => JSON.parse(localStorage.getItem("whitey.e2e.lastExport")!));
  expect(file).toMatchObject({ name: expect.stringMatching(/^Whitey selection .*\.png$/), head: expect.stringMatching(/^89504e470d0a1a0a/) });
});

test("a phone previews the selection, cancels cleanly and opens the chooser only on request", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(() => {
    (window as any).WhiteyShare = {
      chooserState() { return (window as any).ready ? "opened" : "starting"; },
      appendPng(data: string, first: boolean, last: boolean) {
        if (first) (window as any).data = "";
        (window as any).data += atob(data);
        if (last) (window as any).chooser = true;
        return true;
      },
    };
  });
  await openBoard(page, true);
  const dialog = await openImage(page, true);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  expect(await page.evaluate(() => (window as any).data)).toBeUndefined();
  await openImage(page, true);
  const share = dialog.getByRole("button", { name: "Share PNG" });
  await expect(share).toBeInViewport();
  expect(await dialog.evaluate(d => d.scrollWidth <= d.clientWidth)).toBe(true);
  await page.setViewportSize({ width: 640, height: 320 });
  await dialog.getByRole("radio", { name: "Paper" }).click();
  await expect(share).toBeInViewport();
  expect(await dialog.evaluate(d => d.scrollWidth <= d.clientWidth)).toBe(true);
  await share.click();
  await expect(dialog.locator(".export-status")).toContainText("Opening Android");
  await expect(share).toBeDisabled();
  await page.evaluate(() => { (window as any).ready = true; });
  await expect(dialog).toBeHidden();
  expect(await page.evaluate(async () => {
    if (!(window as any).chooser) return null;
    const bytes = Uint8Array.from((window as any).data as string, ch => ch.charCodeAt(0));
    const png = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
    const ctx = document.createElement("canvas").getContext("2d")!;
    ctx.drawImage(png, 0, 0);
    const pixel = Array.from(ctx.getImageData(0, 0, 1, 1).data);
    png.close();
    const ed: Editor = (window as any).whitey.editor;
    return { pixel, selection: [...ed.selection], edits: ed.history.save().undo.length };
  })).toEqual({ pixel: [248, 245, 239, 255], selection: ["clipped"], edits: 0 });
});

test("a small transparent Android PNG does not wait for a stalled canvas encoder callback", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 716 });
  await page.addInitScript(() => {
    (window as any).WhiteyShare = {
      chooserState() { return "opened"; },
      appendPng(data: string, first: boolean, last: boolean) {
        if (first) (window as any).data = "";
        (window as any).data += atob(data);
        if (last) (window as any).opens = ((window as any).opens ?? 0) + 1;
        return true;
      },
    };
  });
  await openBoard(page, true);
  const dialog = await openImage(page, true);
  await dialog.getByRole("radio", { name: "1×" }).click();
  await dialog.getByRole("radio", { name: "Paper" }).click();
  await dialog.getByRole("radio", { name: "See-through" }).click();
  await page.evaluate(() => { HTMLCanvasElement.prototype.toBlob = () => {}; });
  await dialog.getByRole("button", { name: "Share PNG" }).click();
  await expect(dialog).toBeHidden({ timeout: 3000 });
  expect(await page.evaluate(async () => {
    const png = Uint8Array.from((window as any).data as string, c => c.charCodeAt(0));
    const image = await createImageBitmap(new Blob([png], { type: "image/png" }));
    const ctx = document.createElement("canvas").getContext("2d")!;
    ctx.drawImage(image, 0, 0);
    image.close();
    return { alpha: ctx.getImageData(0, 0, 1, 1).data[3], opens: (window as any).opens };
  })).toEqual({ alpha: 0, opens: 1 });
});
