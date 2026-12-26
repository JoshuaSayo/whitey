import { expect, test } from "@playwright/test";

test("panning reuses shadows and leaves unchanged labels alone, while saved pictures keep the real shadow", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true })));
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText("New board");
  const result = await page.evaluate(async () => {
    const app = (window as any).whitey;
    const now = "2026-01-01T00:00:00.000Z";
    const items = [
      { id: "note", type: "note", x: 100, y: 200, w: 200, h: 120, fontSize: 20, color: "#ffeaa8", text: "Plain", link: "https://example.com" },
      { id: "card", type: "link", x: 400, y: 200, w: 240, h: 90, url: "https://example.com", title: "A card" },
    ];
    const json = JSON.stringify({ format: "whitey", version: 28, view: { x: 0, y: 0, zoom: 1 }, meta: { created: now, modified: now, app: "0.2.4" }, items, assets: {} });
    app.platform.openBoardFile = async () => ({ name: "Pan.whitey", path: "pan", json });
    await app.openBoard();
    const { editor, renderer } = app;
    let draws = 0;
    const draw = renderer.renderMain;
    renderer.renderMain = function () {
      draws++;
      draw.call(this);
    };
    const frame = () => new Promise(requestAnimationFrame);
    const pan = async (y: number) => {
      editor.setView({ x: 0, y, zoom: 1 });
      await frame();
      await frame();
    };
    await pan(0);
    await pan(1);
    let blurs = 0;
    const real = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, "shadowBlur")!;
    Object.defineProperty(CanvasRenderingContext2D.prototype, "shadowBlur", {
      configurable: true,
      get: real.get,
      set(v) {
        if (v) blurs++;
        real.set!.call(this, v);
      },
    });
    const changes: string[] = [];
    const watch = new MutationObserver((list) => list.forEach((m) => changes.push((m.target as Element).className ?? "text")));
    for (const el of document.querySelectorAll(".save-state, .zoom-label")) watch.observe(el, { childList: true, characterData: true, subtree: true, attributes: true });
    draws = 0;
    for (let y = 2; y < 12; y++) await pan(y);
    const panning = { draws, blurs, changes: changes.length };
    watch.disconnect();
    blurs = 0;
    const c = document.createElement("canvas").getContext("2d")!;
    renderer.drawItemsAt(c, editor.items, 1);
    Object.defineProperty(CanvasRenderingContext2D.prototype, "shadowBlur", real);
    // Just below the note: darker than the paper color, so its shadow is there.
    const d = renderer.dpr;
    const n = editor.items[0], v = editor.view;
    const [r] = renderer.mainCtx.getImageData((n.x + n.w / 2 - v.x) * d, (n.y + n.h + 4 - v.y) * d, 1, 1).data;
    return { items: editor.items.length, panning, exported: blurs, shade: r };
  });
  expect(result.items).toBe(2);
  expect(result.panning).toEqual({ draws: 10, blurs: 0, changes: 0 });
  expect(result.exported).toBe(2);
  expect(result.shade).toBeLessThan(246);
});
