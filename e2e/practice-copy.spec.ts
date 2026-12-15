import { expect, test, type Page } from "@playwright/test";
import type { Item } from "../src/model/types";

const board = (p: Page) => p.evaluate(() => (window as any).whitey.editor.items as Item[]);
const button = (p: Page, name: string) => p.getByRole("dialog").getByRole("button", { name, exact: true });
const pad = (p: Page) => p.getByLabel("Practice pad");
const guide = (p: Page) => p.getByLabel("Practice reference");

async function open(p: Page) {
  await p.locator("#contextbar").getByRole("button", { name: "Board tools" }).click();
  await p.locator(".popover").getByText("Practice from this", { exact: true }).click();
  await expect(pad(p)).toBeVisible();
}

async function line(p: Page, y: number) {
  const rect = (await pad(p).boundingBox())!;
  await p.mouse.move(rect.x + rect.width * 0.15, rect.y + rect.height * y);
  await p.mouse.down();
  await p.mouse.move(rect.x + rect.width * 0.85, rect.y + rect.height * y, { steps: 12 });
  await p.mouse.up();
}

async function sketch(p: Page) {
  await p.evaluate(() => {
    const ed = (window as any).whitey.editor;
    const lines = [230, 310].map((y) => ({
      id: "line" + y, type: "stroke", points: [300, y, 0.5, 600, y, 0.5],
      color: "#007580", width: 8, pressure: false,
    }));
    ed.setTool("lasso");
    ed.commit(lines, "Sketch", lines.map((s) => s.id));
  });
}

test.beforeEach(async ({ page: p }) => {
  await p.addInitScript(() => localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true })));
  await p.goto("/");
  await expect(p.locator(".save-state")).toHaveText(/Saved|New board/);
});

test("a second try can use the sketch or the trace, and adds only the current ink in one undo", async ({ page: p }) => {
  await sketch(p);
  const original = await board(p);
  await open(p);
  await expect(button(p, "Add to board")).toBeDisabled();
  await line(p, 0.5);
  await button(p, "Second try").click();
  await expect(button(p, "Add to board")).toBeDisabled();
  const a = (await guide(p).boundingBox())!;
  const b = (await pad(p).boundingBox())!;
  expect(a.x + a.width).toBeLessThan(b.x);
  const middle = () => guide(p).evaluate((c: HTMLCanvasElement) =>
    c.getContext("2d")!.getImageData(c.width / 2, c.height / 2, 1, 1).data[3]);
  await button(p, "Original").click();
  expect(await middle()).toBe(0);
  expect(await guide(p).evaluate((c: HTMLCanvasElement) =>
    c.getContext("2d")!.getImageData(c.width / 2, 0, 1, c.height).data.some((v) => v > 0))).toBe(true);
  await button(p, "First try").click();
  expect(await middle()).toBeGreaterThan(0);
  await line(p, 0.2);
  await line(p, 0.8);
  await button(p, "Retry").click();
  await expect(button(p, "Add to board")).toBeDisabled();
  await p.keyboard.press("Control+z");
  await expect(button(p, "Add to board")).toBeEnabled();
  await button(p, "Trace").click();
  await button(p, "Undo").click();
  await expect(button(p, "Add to board")).toBeDisabled();
  await button(p, "Second try").click();
  await expect(button(p, "First try")).toBeDisabled();
  expect(await board(p)).toEqual(original);
  await button(p, "Add to board").click();
  await expect(pad(p)).toBeHidden();
  const result = await board(p);
  expect(result.slice(0, 2)).toEqual(original);
  expect(result.slice(2).map((s) => s.type)).toEqual(["stroke", "stroke"]);
  expect(await p.evaluate(() => [...(window as any).whitey.editor.selection])).toEqual(result.slice(2).map((s) => s.id));
  await p.keyboard.press("Control+z");
  await expect.poll(() => board(p)).toEqual(original);
  await p.keyboard.press("Control+y");
  await expect.poll(() => board(p)).toEqual(result);
});

test("a pasted picture can fade or hide independently of the trace, and closing discards both tries", async ({ page: p }) => {
  await p.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 220;
    canvas.height = 150;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#007580";
    ctx.fillRect(0, 0, 220, 150);
    const image = await new Promise<Blob>((done) => canvas.toBlob((b) => done(b!)));
    const paste = new DataTransfer();
    paste.items.add(new File([image], "ref.png", { type: "image/png" }));
    document.body.dispatchEvent(new ClipboardEvent("paste", { clipboardData: paste, bubbles: true, cancelable: true }));
  });
  await expect.poll(async () => (await board(p)).length).toBe(1);
  const original = await board(p);
  await open(p);
  await expect.poll(() => guide(p).evaluate((c: HTMLCanvasElement) =>
    [...c.getContext("2d")!.getImageData(c.width / 2, c.height / 2, 1, 1).data])).toEqual([0, 117, 128, 255]);
  const fade = p.getByRole("slider", { name: "Guide opacity" });
  await fade.press("End");
  await fade.press("ArrowLeft");
  await expect(guide(p)).toHaveCSS("opacity", "0.95");
  await line(p, 0.5);
  await button(p, "Hide guide").click();
  await expect(guide(p)).toHaveCSS("opacity", "0");
  await expect(pad(p)).toHaveCSS("opacity", "1");
  await button(p, "Show guide").click();
  await expect(guide(p)).toHaveCSS("opacity", "0.95");
  await button(p, "Second try").click();
  await line(p, 0.7);
  await p.keyboard.press("Escape");
  await expect(pad(p)).toBeHidden();
  expect(await board(p)).toEqual(original);
  await open(p);
  await expect(button(p, "Add to board")).toBeDisabled();
  await button(p, "Second try").click();
  await expect(button(p, "Add to board")).toBeDisabled();
  await button(p, "Close practice").click();
  await open(p);
  await line(p, 0.4);
  await button(p, "Add to board").click();
  expect(await board(p)).toEqual([...original, expect.objectContaining({ type: "stroke" })]);
});

test("the reference and second pad stay reachable in narrow portrait and landscape", async ({ page: p }) => {
  await sketch(p);
  await open(p);
  await p.setViewportSize({ width: 340, height: 680 });
  await line(p, 0.5);
  await button(p, "Second try").click();
  for (const [width, height] of [[340, 680], [740, 360]]) {
    await p.setViewportSize({ width, height });
    const dialog = p.locator("dialog");
    expect(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth)).toBe(true);
    const a = (await guide(p).boundingBox())!;
    const b = (await pad(p).boundingBox())!;
    expect(a.y + a.height < b.y || a.x + a.width < b.x).toBe(true);
    expect(b.width).toBeGreaterThan(180);
    await line(p, 0.6);
    await expect(button(p, "Add to board")).toBeEnabled();
  }
});
