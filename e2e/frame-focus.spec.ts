import { expect, test, type Page } from "@playwright/test";
import type { Editor, Tool } from "../src/editor/editor";

async function open(page: Page, mobile = false) {
  await page.addInitScript(phone => {
    if (localStorage.getItem("whitey.workspace")) return;
    const frame = (id: string, x: number) => ({
      type: "shape", kind: "rect", id, frame: id, x1: x, y1: 150, x2: x + 380, y2: 490,
      width: 2, fill: false, color: "#7153be",
    });
    const note = (id: string, x: number, frameId?: string) => ({
      type: "note", id, text: id, frameId, x, y: 250, w: 116, h: 81, color: "#ffeaa8", fontSize: 18,
    });
    const stroke = (id: string, frameId?: string) => ({
      type: "stroke", id, frameId, color: "#252435", pressure: false, width: 4, points: [90,400,.5,220,400,.5],
    });
    if (phone) localStorage.setItem("whitey.e2e.mobile", "1");
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true, fingerDraws: true }));
    localStorage.setItem("whitey.workspace", JSON.stringify({
      format: "whitey", version: 18, view: { x: 0, y: 0, zoom: 1 },
      meta: { created: "2026-12-01T00:00:00.000Z", modified: "2026-12-01T00:00:00.000Z", app: "0.2.2" },
      items: [frame("Lesson", 30), frame("Other", 230), note("Mine", 242, "Lesson"),
        note("Adjacent", 242, "Other"), note("Loose", 80), stroke("Ink", "Lesson"), stroke("Private")],
    }));
  }, mobile);
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText("Saved");
}
const editor = (page: Page) => page.evaluate(() => {
  const ed: Editor = (window as any).whitey.editor;
  return { items: ed.items, view: ed.view, tool: ed.tool, selection: [...ed.selection], focus: ed.focusFrameId };
});
const tool = (page: Page, value: Tool) => page.evaluate(t => {
  const ed: Editor = (window as any).whitey.editor;
  ed.setTool(t);
  ed.eraserMode = "whole";
}, value);

test("double-clicking a frame title isolates overlapping selection, erase and new ink without cropping the saved board", async ({page}) => {
  await open(page);
  await tool(page, "lasso");
  const base = await editor(page);
  await page.mouse.dblclick(115, 165);
  await expect(page.getByRole("group", { name: "Frame focus" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as any).whitey.editor.gliding)).toBe(false);
  const {view} = await editor(page);
  const x = (v: number) => (v - view.x) * view.zoom, y = (v: number) => (v - view.y) * view.zoom;
  await page.mouse.click(x(284), y(280));
  expect((await editor(page)).selection).toEqual(["Mine"]);
  await tool(page, "eraser");
  await page.mouse.click(x(160), y(400));
  const after = (await editor(page)).items;
  expect(after.some(i => i.id === "Ink")).toBe(false);
  expect(after.find(i => i.id === "Private")).toEqual(base.items.find(i => i.id === "Private"));
  await page.keyboard.press("Control+z");
  expect((await editor(page)).items).toEqual(base.items);
  await tool(page, "pen");
  await page.mouse.move(x(255), y(358));
  await page.mouse.down();
  await page.mouse.move(x(325), y(368), {steps:6});
  await page.mouse.up();
  expect((await editor(page)).items.at(-1)).toMatchObject({type:"stroke",frameId:"Lesson"});
  await page.keyboard.press("Control+s");
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("whitey.workspace")!).items.length)).toBe(base.items.length + 1);
  await page.reload();
  await expect(page.locator(".save-state")).toHaveText("Saved");
  const reopened = await editor(page);
  expect(reopened.view).toEqual(base.view);
  expect(reopened.focus).toBeUndefined();
  expect(reopened.items.slice(0,base.items.length)).toEqual(base.items);
  expect(reopened.items.at(-1)).toMatchObject({type:"stroke",frameId:"Lesson"});
});

test("Board tools can enter focus, Escape leaves it, and a normal pen double-tap on the title leaves no dot", async ({page}) => {
  await open(page);
  await tool(page, "lasso");
  await page.mouse.click(116, 166);
  await page.locator("#contextbar .board-actions").click();
  await page.getByRole("button", {name:"Focus frame",exact:true}).click();
  const strip=page.getByRole("group", {name:"Frame focus"});
  await expect(strip).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(strip).toBeHidden();
  await tool(page, "pen");
  const before=await editor(page);
  await page.mouse.dblclick(115,165);
  await expect(strip).toBeVisible();
  await tool(page, "eraser");
  await strip.getByRole("button",{name:"Done with frame focus",exact:true}).click();
  expect(await editor(page)).toEqual(before);
});

test("a frame with a locked member shows Board tools on the first click without moving it", async ({ page }) => {
  await open(page);
  await tool(page, "lasso");
  await page.evaluate(() => {
    const ed: Editor = (window as any).whitey.editor;
    ed.setLocked(["Mine"], true);
  });
  const before = await editor(page);
  await page.mouse.click(114, 165);
  const tools = page.locator("#contextbar .board-actions");
  await expect(tools).toBeVisible();
  await expect(page.locator("#toast")).not.toContainText("Unlock the contents");
  await tools.click();
  await page.getByRole("button", { name: "Check frame contents", exact: true }).click();
  await expect(page.locator(".frame-contents")).toContainText("Unlock the frame");
  await page.keyboard.press("Escape");
  await page.mouse.move(114, 165);
  await page.mouse.down();
  await page.mouse.move(180, 205, { steps: 6 });
  await page.mouse.up();
  await expect(page.locator("#toast")).toContainText("Unlock the contents");
  await expect(tools).toBeVisible();
  expect((await editor(page)).items).toEqual(before.items);
});

test("Android tablet Back cancels the open match dialog before leaving the frame", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await open(page, true);
  await tool(page, "lasso");
  const before = await editor(page);
  await page.mouse.dblclick(114, 165);
  const strip = page.getByRole("group", { name: "Frame focus" });
  await expect(strip).toBeVisible();
  await page.evaluate(() => (window as any).whitey.editor.selectExact(["Mine"]));
  await page.locator("#contextbar .board-actions").click();
  await page.getByRole("button", { name: "Select similar", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await page.evaluate(() => history.back());
  await expect(dialog).toBeHidden();
  await expect(strip).toBeVisible();
  expect((await editor(page)).selection).toEqual(["Mine"]);
  await page.evaluate(() => history.back());
  await expect(strip).toBeHidden();
  expect(await editor(page)).toEqual(before);
});

test.describe("narrow touch", () => {
  test.use({hasTouch:true,viewport:{width:320,height:640},reducedMotion:"reduce"});
  test("native Android Back closes Layers, then the frame even without a second WebView history event", async ({ page }) => {
    await open(page, true);
    await tool(page, "lasso");
    const before = await editor(page);
    await page.evaluate(() => {
      const win = window as any;
      win.whitey.platform.onHardwareBack = (handler: () => void) => {
        if (win.sendBack) throw Error("two native Back listeners");
        win.sendBack = handler;
        return () => { delete win.sendBack; };
      };
    });
    const listening = () => page.evaluate(() => typeof (window as any).sendBack === "function");
    const back = () => page.evaluate(() => (window as any).sendBack());
    const enter = async () => {
      await page.touchscreen.tap(114, 165);
      await page.touchscreen.tap(114, 165);
      await expect(page.getByRole("button", { name: "Done with frame focus" })).toBeVisible();
      expect(await listening()).toBe(true);
    };
    expect(await listening()).toBe(false);
    await enter();
    await page.locator('[data-tour="layers"]').tap();
    await expect(page.locator("#layers")).toBeVisible();
    await back();
    await expect(page.locator("#layers")).toBeHidden();
    expect((await editor(page)).focus).toBe("Lesson");
    expect(await listening()).toBe(true);
    await back();
    expect(await editor(page)).toEqual(before);
    expect(await listening()).toBe(false);
    await expect.poll(() => page.evaluate(() => !!history.state?.whiteyFrame)).toBe(false);
    await enter();
    await page.locator(".add-btn").tap();
    const line = page.locator(".sheet-tile").getByText("Line", { exact: true });
    await expect(line).toBeVisible();
    await back();
    await expect(line).toBeHidden();
    await expect.poll(() => page.evaluate(() => !!history.state?.whiteyFrame)).toBe(true);
    expect((await editor(page)).focus).toBe("Lesson");
    await page.getByRole("button", { name: "Done with frame focus" }).tap();
    expect(await listening()).toBe(false);
    expect(await editor(page)).toEqual(before);
  });

  test("Android Back closes Layers before releasing frame protection", async ({ page }) => {
    await open(page, true);
    await tool(page, "lasso");
    const before = await editor(page);
    await page.touchscreen.tap(114, 165);
    await page.touchscreen.tap(114, 165);
    const strip = page.getByRole("group", { name: "Frame focus" });
    await expect(strip).toBeVisible();
    await page.getByRole("button", { name: "Menu", exact: true }).tap();
    await page.locator(".main-menu").getByText("View & layers").tap();
    await page.locator(".popover").getByText("View layers").tap();
    const panel = page.locator("#layers");
    await expect(panel).toBeVisible();
    await expect(panel).toContainText("Mine");
    await expect(panel).not.toContainText("Adjacent");
    await page.evaluate(() => history.back());
    await expect(panel).toBeHidden();
    await expect(strip).toBeVisible();
    expect((await editor(page)).focus).toBe("Lesson");
    await page.evaluate(() => history.back());
    await expect(strip).toBeHidden();
    expect(await editor(page)).toEqual(before);
  });

  test("landscape Layers leaves the focus controls visible and tappable", async ({ page }) => {
    await open(page, true);
    await tool(page, "lasso");
    await page.touchscreen.tap(114, 165);
    await page.touchscreen.tap(114, 165);
    const done = page.getByRole("button", { name: "Done with frame focus", exact: true });
    await expect(done).toBeVisible();
    await page.getByRole("button", { name: "Menu", exact: true }).tap();
    await page.locator(".main-menu").getByText("View & layers").tap();
    await page.locator(".popover").getByText("View layers").tap();
    await page.getByRole("button", { name: "Find layers" }).tap();
    for (const [width, height] of [[640, 320], [780, 360]]) {
      await page.setViewportSize({ width, height });
      await expect.poll(() => done.evaluate(el => {
        const r = el.getBoundingClientRect();
        const panel = document.getElementById("layers")!.getBoundingClientRect();
        return r.right <= panel.left && el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      })).toBe(true);
    }
    await done.tap();
    await expect(page.locator("#layers")).toBeHidden();
    await expect(done).toBeHidden();
  });

  test("double tap, fit and Android Back return to the original view",async({page})=>{
    await open(page,true);
    await tool(page, "lasso");
    const before=await editor(page);
    await page.touchscreen.tap(114,165);
    await page.touchscreen.tap(114,165);
    const strip=page.getByRole("group",{name:"Frame focus"});
    await expect(strip).toBeVisible();
    await strip.getByRole("button",{name:/Fit Lesson/}).tap();
    await expect(strip.getByRole("button",{name:"Done with frame focus",exact:true})).toBeInViewport({ratio:1});
    await page.evaluate(()=>history.back());
    await expect(strip).toBeHidden();
    expect(await editor(page)).toEqual(before);
  });
});
