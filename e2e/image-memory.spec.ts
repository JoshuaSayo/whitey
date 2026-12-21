import { test, expect, type Page } from "@playwright/test";

async function zoom(page: Page, zoom: number) {
  await page.evaluate(z => {
    const ed = (window as any).whitey.editor;
    ed.setView({x: -ed.viewportW / (2 * z), y: -ed.viewportH / (2 * z), zoom: z});
  }, zoom);
}

const size = (page: Page) => page.evaluate(() => {
  const w = window as any;
  const bitmap = w.whitey.assets.bitmap(w.assetName);
  return [bitmap?.width, bitmap?.height];
});

for (const mobile of [false, true]) {
  test("releases a zoomed photo and keeps the original intact on " + (mobile ? "mobile" : "desktop"), async ({page}) => {
    if (mobile) await page.setViewportSize({width: 360, height: 740});
    await page.addInitScript(phone => {
      localStorage.setItem("whitey.settings", JSON.stringify({tourDone: true}));
      if (phone) localStorage.setItem("whitey.e2e.mobile", "1");
    }, mobile);
    await page.goto("/");
    await expect(page.locator(".save-state")).toHaveText(/Saved|New board/);
    const errors: Error[] = [];
    page.on("pageerror", e => errors.push(e));
    await page.evaluate(async () => {
      const w = window as any;
      const c = document.createElement("canvas");
      c.width = 4096;
      c.height = 2048;
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = "#ffcc11";
      ctx.fillRect(0, 0, c.width, c.height);
      const blob: Blob = await new Promise(resolve => c.toBlob(b => resolve(b!), "image/png"));
      c.width = c.height = 0;
      w.assetName = (await w.whitey.assets.add(blob)).name;
      w.startBytes = (await w.whitey.assets.exportAssets([w.assetName])).assets[w.assetName];
      const ed = w.whitey.editor;
      ed.commit([{type:"image", id:"photo", x:-200, y:-100, w:400, h:200, src:w.assetName}], "Add photo");
    });
    const preview = mobile ? [1024, 512] : [1536, 768];
    await zoom(page, 1);
    await expect.poll(() => size(page)).toEqual(preview);
    await zoom(page, 6);
    await expect.poll(() => size(page)).toEqual([4096, 2048]);
    await page.evaluate(() => {
      const w = window as any;
      w.fullPhoto = w.whitey.assets.bitmap(w.assetName);
    });
    await zoom(page, 1);
    await expect.poll(() => size(page), {timeout: 8000}).toEqual(preview);
    expect(await page.evaluate(() => (window as any).fullPhoto.width)).toBe(0);
    await page.evaluate(() => {
      const app = (window as any).whitey;
      app.editor.setTool("lasso");
      app.editor.select(["photo"]);
      app.studio("crop");
    });
    await expect(page.getByLabel("Crop zoom")).toBeVisible();
    expect(await size(page)).toEqual([4096, 2048]);
    await page.getByLabel("Crop zoom").fill("240");
    await page.getByRole("button", {name:"Apply crop"}).click();
    expect(await page.evaluate(() => (window as any).whitey.editor.items[0].crop.w)).toBeLessThan(0.5);
    await page.keyboard.press("Control+z");
    expect(await page.evaluate(async () => {
      const w = window as any;
      const bytes = await w.whitey.assets.exportAssets([w.assetName]);
      return [w.whitey.editor.items[0]?.crop ?? null, !!w.startBytes && bytes.assets[w.assetName] === w.startBytes];
    })).toEqual([null, true]);
    await expect.poll(() => size(page), {timeout: 8000}).toEqual(preview);
    expect(errors).toEqual([]);
  });
}
