import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true })));
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText(/New board|Saved/);
});

const rect = {
  id: "box", type: "shape", kind: "rect", x1: -140, y1: -70, x2: 30, y2: 35,
  color: "#423cff", width: 4, fill: true, rot: Math.PI / 4,
};

for (const touch of [false, true]) {
  test.describe(touch ? "Touch" : "Mouse", () => {
    test.use({ hasTouch: touch });
    test("a side drag keeps tilted shapes and groups square to their own axes", async ({ page }) => {
      const cdp = await page.context().newCDPSession(page);
      const oval = { ...rect, id: "oval", kind: "ellipse", x1: 30, x2: 190, rot: -Math.PI / 6 };
      for (const original of [[rect], [oval], [rect, oval].map(i => ({ ...i, groupId: "pair" }))]) {
        const box = await page.evaluate(items => {
          const { editor, renderer } = (window as any).whitey;
          editor.commit(items, "Add artwork");
          editor.setTool("lasso");
          editor.select(items.map(item => item.id));
          return renderer.selectionScreenBox();
        }, original);
        if (touch) {
          const x = Math.round((box.minX + box.maxX) / 2);
          const y = Math.round(box.minY) + 4;
          await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
          await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y - 64 }] });
          await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        } else {
          const x = Math.round(box.maxX) + 3;
          const y = Math.round((box.minY + box.maxY) / 2);
          await page.mouse.move(x, y);
          await page.mouse.down();
          await page.mouse.move(x + 86, y);
          await page.mouse.up();
        }
        const result = await page.evaluate(() => {
          const { editor, renderer } = (window as any).whitey;
          return { box: renderer.selectionScreenBox(), items: editor.items };
        });
        for (const [i, item] of original.entries()) {
          const resized = result.items[i];
          expect.soft(resized.rot).toBeCloseTo(item.rot, 6);
          if (original.length > 1) {
            const sx = (resized.x2 - resized.x1) / (item.x2 - item.x1);
            const sy = (resized.y2 - resized.y1) / (item.y2 - item.y1);
            expect.soft(sx).toBeCloseTo(sy, 6);
          }
        }
        if (touch) {
          expect.soft(result.box.maxY).toBeCloseTo(box.maxY, 1);
          expect.soft(box.minY - result.box.minY).toBeCloseTo(64, 1);
        } else {
          expect.soft(result.box.minX).toBeCloseTo(box.minX, 1);
          expect.soft(result.box.maxX - box.maxX).toBeCloseTo(86, 1);
        }
        await page.keyboard.press("Control+z");
        expect(await page.evaluate(() => (window as any).whitey.editor.items)).toEqual(original);
      }
    });
  });
}

test("a note's minimum size keeps a mixed selection anchored", async ({ page }) => {
  const note = { id: "n", type: "note", x: 30, y: -40, w: 135, h: 115, fontSize: 12, text: "Draft", color: "#ffffcc" };
  const box = await page.evaluate(items => {
    const { editor, renderer } = (window as any).whitey;
    editor.commit(items, "Add note and artwork");
    editor.setTool("lasso");
    editor.select(items.map(i => i.id));
    return renderer.selectionScreenBox();
  }, [rect, note]);
  const y = Math.round((box.minY + box.maxY) / 2);
  await page.mouse.move(box.maxX, y);
  await page.mouse.down();
  await page.mouse.move(box.minX - 18, y);
  await page.mouse.up();
  const result = await page.evaluate(() => {
    const { editor, renderer } = (window as any).whitey;
    return { box: renderer.selectionScreenBox(), shape: editor.items[0], note: editor.items[1] };
  });
  const scale = (result.shape.x2 - result.shape.x1) / (rect.x2 - rect.x1);
  expect(result.note.w).toBeGreaterThanOrEqual(40);
  expect(result.note.w).toBeCloseTo(note.w * scale);
  expect(result.note.h).toBeCloseTo(note.h * scale);
  expect(result.note.fontSize).toBeCloseTo(note.fontSize * scale);
  expect(result.box.maxX).toBeLessThan(box.maxX);
  expect(result.box.minX).toBeCloseTo(box.minX, 1);
  expect(result.box.minY + result.box.maxY).toBeCloseTo(box.minY + box.maxY, 1);
});

test("zoomed-out frame titles leave room for handles and return on deselection", async ({ page }) => {
  const frame = { ...rect, id: "f", rot: undefined, frame: "Plans", frameOrder: 1, x1: -187, y1: -112, x2: 187, y2: 112 };
  const other = { ...frame, id: "g", frame: "Ideas", frameOrder: 2, x1: 320, x2: 694 };
  await page.evaluate(items => {
    const { editor } = (window as any).whitey;
    editor.commit(items, "Add frames");
    editor.setTool("lasso");
    const zoom = 0.55;
    editor.setView({ zoom, x: -editor.viewportW / (2 * zoom), y: -editor.viewportH / (2 * zoom) });
  }, [frame, other, { ...rect, frameId: frame.id }]);
  const titles = page.locator(".semantic-titles button");
  await expect(titles).toHaveCount(2);
  const box = await page.evaluate(() => {
    const { editor, renderer } = (window as any).whitey;
    editor.select(["f", "box"]);
    return renderer.selectionScreenBox();
  });
  await expect(titles.filter({ hasText: "Plans" })).toHaveCount(0);
  await expect(titles.filter({ hasText: "Ideas" })).toBeVisible();
  const x = Math.round((box.minX + box.maxX) / 2);
  const y = Math.round(box.minY) - 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 43);
  await page.mouse.up();
  const result = await page.evaluate(() => (window as any).whitey.renderer.selectionScreenBox());
  expect(result.maxY).toBeCloseTo(box.maxY, 1);
  expect(box.minY - result.minY).toBeCloseTo(43, 1);
  await page.evaluate(() => (window as any).whitey.editor.select([]));
  await expect(titles).toHaveCount(2);
});
