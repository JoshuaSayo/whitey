import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

async function nightClass(p: Page, phone = false) {
  await p.addInitScript(mobile => {
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
    if (mobile) localStorage.setItem("whitey.e2e.mobile", "1");
  }, phone);
  await p.goto("/");
  await p.waitForFunction(() => (window as any).whitey?.editor);
  const json = readFileSync("website/boards/Whitey-Night-Class.whitey", "utf8");
  await p.evaluate(json => (window as any).whitey.openBoardJson({ name: "Night Class.whitey" }, json), json);
  await p.evaluate(() => document.fonts.ready);
}

async function select(p: Page, kind: string) {
  await p.evaluate(kind => {
    const ed = (window as any).whitey.editor;
    const item = ed.items.find((it: any) => it.id === kind || (it.type === kind && !it.hidden && !it.groupId));
    ed.setTool("lasso");
    ed.revealItems([item.id]);
    ed.select([item.id]);
  }, kind);
}

async function visibleTools(p: Page) {
  return p.locator(".dock-scroll").evaluate(row => {
    const { left, right } = row.getBoundingClientRect();
    const result: string[] = [];
    for (const b of row.querySelectorAll("button")) {
      const r = b.getBoundingClientRect();
      if (r.right <= left + 1 || r.left >= right - 1) continue;
      if (r.left < left - 1 || r.right > right + 1) throw new Error("Cut off: " + b.ariaLabel);
      result.push(b.ariaLabel!);
    }
    return result;
  });
}

test.describe("selection dock", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 716 }, reducedMotion: "reduce" });

  test("each tap shows whole tools, through the last action and back to the first", async ({ page: p }) => {
    await nightClass(p, true);
    const dock = p.locator("#contextbar");
    for (const [width, height, kind] of [
      [360, 716, "plan"], [360, 716, "stroke"], [320, 520, "image"], [320, 285, "text"],
      [400, 750, "note"], [716, 360, "stroke"],
    ] as const) {
      await p.setViewportSize({ width, height });
      await select(p, kind);
      await expect(dock.locator(".dock-done")).toBeInViewport({ ratio: 1 });
      const labels = await dock.locator(".dock-scroll button").evaluateAll(bs => bs.map(b => b.ariaLabel));
      const first = await visibleTools(p);
      const seen = [...first];
      const next = dock.locator(".dock-page");
      if (await next.isVisible()) {
        const pages = await dock.locator(".dock-set").count();
        for (let i = 1; i < pages; i++) {
          await expect(next).toHaveAccessibleName("More selection tools");
          await next.tap();
          await expect.poll(() => dock.locator(".dock-scroll").evaluate(el => Math.round(el.scrollLeft / el.clientWidth))).toBe(i);
          seen.push(...await visibleTools(p));
        }
        await expect(next).toHaveAccessibleName("First selection tools");
        await next.tap();
        await expect.poll(() => dock.locator(".dock-scroll").evaluate(el => el.scrollLeft)).toBe(0);
        expect(await visibleTools(p)).toEqual(first);
      }
      expect(seen).toEqual(labels);
      await dock.locator(".dock-done").tap();
      await expect(dock).toBeHidden();
    }
  });

  test("instant tool changes update the arrow before the next frame", async ({ page: p }) => {
    await p.setViewportSize({ width: 320, height: 520 });
    await nightClass(p, true);
    await select(p, "image");
    const names = await p.locator("#contextbar .dock-page").evaluate((button: HTMLButtonElement) => {
      const row = document.querySelector(".dock-scroll")!;
      const states = [];
      for (let page = 0; page < row.children.length; page++) {
        button.click();
        states.push([Math.round(row.scrollLeft / row.clientWidth), button.ariaLabel]);
      }
      return states;
    });
    expect(names.length).toBeGreaterThan(1);
    expect(names.at(-2)).toEqual([names.length - 1, "First selection tools"]);
    expect(names.at(-1)).toEqual([0, "More selection tools"]);
  });

  test("rotating a selected stroke refits the tools without selecting it again", async ({ page: p }) => {
    await nightClass(p, true);
    await p.setViewportSize({ width: 716, height: 360 });
    await select(p, "stroke");
    const dock = p.locator("#contextbar");
    for (const [width, height] of [[360, 716], [768, 1024], [320, 570]]) {
      await p.setViewportSize({ width, height });
      await expect(dock).toBeVisible();
      if (width === 768) {
        await expect(dock).not.toHaveClass(/as-dock/);
      } else {
        await expect(dock.locator(".dock-done")).toBeInViewport({ ratio: 1 });
        await expect.poll(() => dock.locator(".dock-scroll").evaluate(row =>
          [...row.children].every(group => group.scrollWidth <= group.clientWidth + 1))).toBe(true);
        expect((await visibleTools(p)).length).toBeGreaterThan(0);
      }
    }
  });

  for (const kind of ["Sticky note", "Text"]) {
    test(`${kind} stays editable when the keyboard opens and closes`, async ({ page: p }) => {
      await nightClass(p, true);
      await p.locator(".add-btn").tap();
      await p.getByRole("button", { name: kind, exact: true }).tap();
      const field = p.locator("#note-editor");
      await field.fill("Study the rings");
      const position = () => p.evaluate(() => {
        const { view, items } = (window as any).whitey.editor;
        const { x, y, id } = items.at(-1);
        return { view, x, y, id };
      });
      const original = await position();
      const box = await field.boundingBox();
      for (const [width, height] of [[360, 359], [360, 283], [320, 228], [716, 230], [360, 716]]) {
        await p.setViewportSize({ width, height });
        await expect.poll(() => field.evaluate(el => {
          const r = el.getBoundingClientRect();
          const s = getComputedStyle(el);
          const x = r.left + parseFloat(s.paddingLeft) + 6;
          const y = r.top + parseFloat(s.paddingTop) + parseFloat(s.fontSize) / 2;
          return document.elementFromPoint(x, y) === el && document.elementFromPoint(x, r.bottom - 8) === el;
        })).toBe(true);
        await expect(field).toBeFocused();
        expect(await position()).toEqual(original);
        if (height === 283) await p.keyboard.insertText("!");
      }
      await expect(field).toHaveValue("Study the rings!");
      await expect.poll(async () => (await field.boundingBox())?.y).toBe(box!.y);
      await field.press("Escape");
      await expect(field).toBeHidden();
      const saved = () => p.evaluate(id => (window as any).whitey.editor.items.find((i: any) => i.id === id)?.text, original.id);
      expect(await saved()).toBe("Study the rings!");
      await p.keyboard.press("Control+z");
      expect(await saved()).toBe(kind === "Text" ? undefined : "");
    });
  }

  test("tabbing keeps text controls in view through rotation and a style change", async ({ page: p }) => {
    await nightClass(p, true);
    await select(p, "text");
    const dock = p.locator("#contextbar");
    const bold = dock.getByRole("button", { name: "Bold", exact: true });
    await dock.getByRole("button", { name: "Board tools" }).focus();
    for (let i = 0; i < 12 && !await bold.evaluate(b => b === document.activeElement); i++) {
      await p.keyboard.press("Tab");
      await expect(dock.locator(":focus")).toBeInViewport({ ratio: 1 });
      await visibleTools(p);
    }
    await expect(bold).toBeFocused();
    const before = await bold.getAttribute("aria-pressed");
    await p.keyboard.press("Space");
    await expect(bold).not.toHaveAttribute("aria-pressed", before!);
    await expect(bold).toBeFocused();
    await p.setViewportSize({ width: 716, height: 360 });
    await expect(bold).toBeFocused();
    await expect(bold).toBeInViewport({ ratio: 1 });
    await visibleTools(p);
  });
});

test("zoom labels leave the artwork clear and fit wide glyphs and two-digit counts", async ({ page: p }) => {
  await p.setViewportSize({ width: 1440, height: 900 });
  await nightClass(p);
  await p.evaluate(() => {
    const ed = (window as any).whitey.editor;
    ed.patchItem("rings", (it: any) => ({ ...it, frame: "WWW observations 月面" }), "Rename");
    ed.setView({ x: -305, y: -719, zoom: 0.31 });
  });
  const labels = p.locator(".semantic-titles button");
  await expect(labels).toHaveCount(6);
  const clipped = await labels.locator("span").evaluateAll(spans =>
    spans.filter(s => s.scrollWidth > s.clientWidth + 1).map(s => s.textContent));
  expect(clipped).toEqual([]);
  const rings = labels.filter({ hasText: "WWW observations" });
  const r = (await rings.boundingBox())!;
  expect(r.y + r.height).toBeLessThanOrEqual((957 + 719) * 0.31 + 10);
  await rings.focus();
  await p.keyboard.press("Enter");
  await expect.poll(() => p.evaluate(() => (window as any).whitey.editor.view.zoom)).toBeGreaterThan(0.45);
});

test("board tabs retain names and keyboard focus after switching, renaming and closing", async ({ page: p }) => {
  await nightClass(p);
  const selected = p.getByRole("tab", { selected: true });
  await expect(selected).toHaveAccessibleName("Night Class");
  await expect(selected.getByRole("button")).toHaveCount(0);
  await selected.focus();
  await p.keyboard.press("ArrowLeft");
  await expect(selected).toHaveAccessibleName("My board");
  await expect(selected).toBeFocused();
  await p.keyboard.press("F2");
  await p.getByRole("textbox", { name: "Board name" }).fill("Observations");
  await p.keyboard.press("Enter");
  await expect(selected).toHaveAccessibleName("Observations");
  await expect(selected).toBeFocused();
  await p.keyboard.press("Delete");
  await expect(selected).toHaveAccessibleName("Night Class");
  await expect(selected).toBeFocused();
});
