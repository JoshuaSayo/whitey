import { expect, test, type Page } from "@playwright/test";
import type { Editor } from "../src/editor/editor";

async function start(page: Page, mobile = false) {
  await page.addInitScript(phone => {
    if (localStorage.getItem("whitey.workspace")) return;
    if (phone) localStorage.setItem("whitey.e2e.mobile", "1");
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
    const frame = (id: string) => ({
      id, type: "shape", kind: "rect", color: "#6652be", width: 2, fill: false,
      frame: id, frameOrder: id === "A" ? 0 : 1, x1: 120, y1: 110, x2: 540, y2: 430,
    });
    const ink = (id: string, y: number, color: string, frameId?: string) => ({
      id, type: "stroke", points: [210, y, .5, 450, y, .5], color, width: 14, pressure: false, frameId,
    });
    localStorage.setItem("whitey.workspace", JSON.stringify({
      format: "whitey", version: 25, view: { x: 0, y: 0, zoom: 1 },
      meta: { created: "2026-12-01T00:00:00.000Z", modified: "2026-12-01T00:00:00.000Z", app: "0.2.2" },
      items: [
        frame("A"), frame("B"), ink("attached", 180, "#333333", "A"),
        ink("other", 240, "#00cc00", "B"), ink("loose", 300, "#ee0000"), ink("loose2", 360, "#0000ff"),
        { ...ink("cut", 380, "#551044", "A"), points: [490, 380, .5, 590, 390, .5] },
        { id: "private", type: "note", x: 130, y: 170, w: 56, h: 50, text: "Unrelated", color: "#00ff00", fontSize: 16 },
      ],
    }));
  }, mobile);
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText("Saved");
}

async function boardReview(page: Page) {
  await page.evaluate(() => {
    const ed: Editor = (window as any).whitey.editor;
    ed.setTool("lasso");
    ed.select(["A"]);
  });
  await page.locator("#contextbar .board-actions").click();
  await page.getByRole("button", { name: "Check frame contents", exact: true }).click();
  return page.locator(".frame-contents");
}

const owners = (page: Page) => page.evaluate(() => {
  const ed: Editor = (window as any).whitey.editor;
  return ed.items.filter(i => i.type === "stroke").map(i => i.frameId ?? "-");
});

test("choose a single loose mark by keyboard and check actual page colors before changing membership", async ({page}) => {
  await start(page);
  const dialog = await boardReview(page);
  await expect(dialog.getByRole("status")).toContainText("1 may be clipped");
  await expect(dialog).toContainText("Move to frame");
  await expect(dialog).not.toContainText("Unrelated");
  await dialog.locator("canvas").focus();
  await page.keyboard.press("Space");
  const attach = dialog.getByRole("button",{name:"Attach ink"});
  await expect(attach).toBeEnabled();
  await dialog.getByRole("button", {name:"PDF page"}).click();
  const colors = await dialog.locator("canvas").evaluate((c: HTMLCanvasElement) => {
    const data = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    let red = false, green = false, blue = false;
    for (let j = 0; j < data.length; j += 4) {
      red ||= data[j] > 200 && data[j+1] < 32 && data[j+2] < 32;
      green ||= data[j] < 32 && data[j+1] > 175 && data[j+2] < 32;
      blue ||= data[j] < 32 && data[j+1] < 32 && data[j+2] > 200;
    }
    return { red, green, blue };
  });
  expect(colors).toEqual({ red: true, green: false, blue: false });
  await dialog.getByRole("button", {name:"Cancel"}).click();
  expect(await owners(page)).toEqual(["A", "B", "-", "-", "A"]);
  await boardReview(page);
  await dialog.getByLabel("Select all loose ink").check();
  await attach.click();
  expect(await owners(page)).toEqual(["A", "B", "A", "A", "A"]);
  await page.keyboard.press("Control+z");
  expect(await owners(page)).toEqual(["A", "B", "-", "-", "A"]);
  await page.keyboard.press("Control+y");
  await expect(page.locator(".save-state")).toHaveText("Saved");
  await page.reload();
  await expect(page.locator(".save-state")).toHaveText("Saved");
  expect(await owners(page)).toEqual(["A", "B", "A", "A", "A"]);
});

test("a stale review cannot replace new work", async ({page}) => {
  await start(page);
  const d = await boardReview(page);
  await d.getByLabel("Select all loose ink").check();
  await expect(d.getByRole("button", {name:"Attach ink"})).toBeEnabled();
  await page.evaluate(() => {
    const ed: Editor = (window as any).whitey.editor;
    ed.commit(ed.items.filter(i => i.id !== "loose"), "Remove a mark");
  });
  await expect(d.getByRole("button", {name:"Attach ink"})).toBeDisabled();
  await expect(d.getByRole("alert")).toContainText("changed");
  await page.keyboard.press("Escape");
  expect(await owners(page)).toEqual(["A", "B", "-", "A"]);
});

test("a missing picture cannot silently disappear from the review", async ({page}) => {
  await start(page);
  await page.evaluate(() => {
    const ed: Editor = (window as any).whitey.editor;
    ed.commit([...ed.items, {
      id: "missing", type: "image", frameId: "A", src:"caeaa0a3ab7749ff.png", x: 210, y: 270, w: 90, h: 70,
    }], "Missing picture");
  });
  const d = await boardReview(page);
  await d.getByLabel("Select all loose ink").check();
  await expect(d.getByRole("alert")).toContainText("picture");
  await expect(d.getByRole("button", {name:"Attach ink"})).toBeDisabled();
  await d.getByRole("button", {name:"Cancel"}).click();
  expect(await owners(page)).toEqual(["A", "B", "-", "-", "A"]);
});

test.describe("Review frames on a phone", () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 640 } });
  test("return from review to a fresh PDF snapshot with ordering, checks and quality intact", async ({page}) => {
    await start(page, true);
    await page.evaluate(() => (window as any).whitey.exportBoard());
    await page.getByText("Frames to PDF", {exact: true}).tap();
    const pdf = page.locator(".page-pdf");
    await pdf.getByLabel("Include A", {exact:true}).check();
    await pdf.getByLabel("Move A later").tap();
    await pdf.getByLabel("PDF quality").selectOption("1");
    await pdf.getByLabel("Check contents of A").tap();
    const dialog = page.locator(".frame-contents");
    for (const [width, height] of [[320, 640], [640, 320], [360, 720]]) {
      await page.setViewportSize({width, height});
      await expect.poll(() => dialog.evaluate(el => {
        const ok = [el, ...el.querySelectorAll("canvas,button")].every(i => {
          const r = i.getBoundingClientRect();
          return r.x >= 0 && r.y >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
        });
        return ok && el.scrollWidth <= el.clientWidth + 1;
      })).toBe(true);
    }
    await dialog.getByText("Select all loose ink").tap();
    await dialog.getByRole("button", {name:"Attach ink"}).tap();
    await expect(pdf.locator(".pdf-row strong")).toHaveText(["B","A"]);
    await expect(pdf.getByLabel("Include A", {exact:true})).toBeChecked();
    await expect(pdf.getByLabel("Include B", {exact:true})).not.toBeChecked();
    await expect(pdf.getByLabel("PDF quality")).toHaveValue("1");
    await pdf.getByLabel("Check contents of B").tap();
    await page.keyboard.press("Escape");
    await expect(pdf.getByLabel("Include A", {exact:true})).toBeChecked();
    const pending = page.waitForEvent("download");
    await pdf.getByText("Save PDF", {exact:true}).tap();
    const download = await pending;
    const bytes = await (await import("node:fs/promises")).readFile(await download.path());
    expect(bytes.toString("latin1")).toContain("/Count 1");
    const offset = bytes.indexOf(Buffer.from([0xff, 0xd8]));
    const jpeg = bytes.subarray(offset, bytes.indexOf(Buffer.from([0xff, 0xd9]), offset) + 2);
    const pixels = await page.evaluate(async src => {
      const image = new Image();
      image.src = "data:image/jpeg;base64," + src;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(image, 0, 0);
      return [130, 190, 250].map(y => [...ctx.getImageData(210, y, 1, 1).data].slice(0, 3).map(v => v > 160));
    }, jpeg.toString("base64"));
    // White between marks, both newly attached strokes, no green from frame B.
    expect(pixels).toEqual([[true, true, true], [true, false, false], [false, false, true]]);
    expect(await owners(page)).toEqual(["A", "B", "A", "A", "A"]);
  });
});
