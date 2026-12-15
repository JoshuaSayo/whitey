import { expect, test, type Page } from "@playwright/test";

// v0.1.22 "Pictures and links": flip and see-through pictures, link cards from a
// pasted address, links on notes, and opening them. The browser stand-in answers
// web requests from localStorage "whitey.e2e.links" and records opened links in
// window.whiteyOpened (src/platform/browser.ts), so nothing here goes online.

const YT = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
const OEMBED = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(YT)}`;
const FIC = "https://archiveofourown.org/works/123";

const items = (page: Page) => page.evaluate(() => (window as any).whitey.editor.items as any[]);
const selection = (page: Page) => page.evaluate(() => [...(window as any).whitey.editor.selection] as string[]);
const opened = (page: Page) => page.evaluate(() => ((window as any).whiteyOpened ?? []) as string[]);
const savedDoc = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("whitey.workspace") ?? "null"));

/** A small picture as a data: address, standing in for a preview picture on the web. */
async function dataPicture(page: Page, color: string): Promise<string> {
  return page.evaluate((color) => {
    const c = document.createElement("canvas");
    c.width = 160;
    c.height = 90;
    const g = c.getContext("2d")!;
    g.fillStyle = color;
    g.fillRect(0, 0, 160, 90);
    return c.toDataURL("image/png");
  }, color);
}

async function open(page: Page, items: object[] = [], fakes: Record<string, { text: string; contentType?: string }> = {}) {
  await page.addInitScript(
    ([items, fakes]) => {
      if (sessionStorage.getItem("e2e-seeded")) return;
      sessionStorage.setItem("e2e-seeded", "1");
      localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
      localStorage.setItem("whitey.e2e.links", JSON.stringify(fakes));
      localStorage.setItem(
        "whitey.workspace",
        JSON.stringify({ format: "whitey", version: 6, items, view: { x: -640, y: -400, zoom: 1 }, meta: { created: "2026-12-01T00:00:00.000Z", modified: "2026-12-01T00:00:00.000Z", app: "0.1.21" } }),
      );
    },
    [items, fakes] as const,
  );
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText(/Saved/);
}

/** Pretend web answers (set after the page is open, so they can hold data: pictures made in the page). */
const setFakes = (page: Page, fakes: Record<string, { text: string; contentType?: string }>) =>
  page.evaluate((f) => localStorage.setItem("whitey.e2e.links", JSON.stringify(f)), fakes);

async function pasteText(page: Page, text: string) {
  await page.evaluate((text) => {
    const dt = new DataTransfer();
    dt.setData("text/plain", text);
    document.body.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  }, text);
}

async function pastePicture(page: Page) {
  await page.evaluate(async () => {
    const c = document.createElement("canvas");
    c.width = 400;
    c.height = 200;
    const g = c.getContext("2d")!;
    g.fillStyle = "#2e7bd6";
    g.fillRect(0, 0, 200, 200);
    g.fillStyle = "#d9435a";
    g.fillRect(200, 0, 200, 200);
    const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), "image/png"));
    const dt = new DataTransfer();
    dt.items.add(new File([blob], "shot.png", { type: "image/png" }));
    document.body.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  });
}

/** Where a board point is on screen. */
const toScreen = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([x, y]) => {
      const v = (window as any).whitey.editor.view;
      return { x: (x - v.x) * v.zoom, y: (y - v.y) * v.zoom };
    },
    [x, y] as const,
  );

test.describe("link cards", () => {
  test("a pasted YouTube link becomes a card with its title, channel and picture; Open shows it in the browser", async ({ page }) => {
    await open(page);
    const thumb = await dataPicture(page, "#d9435a");
    await setFakes(page, { [OEMBED]: { text: JSON.stringify({ title: "Never Gonna Give You Up", author_name: "Rick Astley", thumbnail_url: thumb }), contentType: "application/json" } });
    // data: pictures are not web addresses, so the card falls back to YouTube's own thumbnail address;
    // let that one answer with the same picture.
    await page.evaluate((thumb) => {
      const real = window.fetch.bind(window);
      window.fetch = ((input: RequestInfo | URL, init?: RequestInit) =>
        String(input).startsWith("https://i.ytimg.com/") ? real(thumb) : real(input, init)) as typeof fetch;
    }, thumb);
    await pasteText(page, YT);
    await expect.poll(async () => (await items(page)).length).toBe(1);
    await expect.poll(async () => (await items(page))[0].title).toBe("Never Gonna Give You Up");
    const [card] = await items(page);
    expect(card).toMatchObject({ type: "link", url: YT, by: "Rick Astley" });
    await expect.poll(async () => !!(await items(page))[0].preview).toBe(true);
    expect(await selection(page)).toEqual([card.id]);

    // One Undo takes the whole card away (its title and picture came with the paste).
    await page.keyboard.press("Control+z");
    expect(await items(page)).toHaveLength(0);
    await page.keyboard.press("Control+y");
    expect((await items(page))[0].title).toBe("Never Gonna Give You Up");

    // Open, in the selection bar.
    await page.locator("#contextbar .open-link").click();
    expect(await opened(page)).toEqual([YT]);
    await expect(page.locator("#toast")).toContainText("browser");

    // The selected card's corner handle still resizes it (the round button sits just inside).
    const c0 = (await items(page))[0];
    const ne = await toScreen(page, c0.x + c0.w, c0.y);
    await page.mouse.move(ne.x + 6, ne.y - 6);
    await page.mouse.down();
    await page.mouse.move(ne.x + 66, ne.y - 40, { steps: 5 });
    await page.mouse.up();
    expect((await items(page))[0].w).toBeGreaterThan(c0.w + 20);
    expect(await opened(page)).toHaveLength(1);

    // The round button on the card's corner opens it too, and so does a double-tap.
    const c = (await items(page))[0];
    const corner = await toScreen(page, c.x + c.w, c.y);
    corner.x -= 20;
    corner.y += 20;
    await page.keyboard.press("Escape");
    await page.mouse.click(corner.x, corner.y);
    expect(await opened(page)).toHaveLength(2);
    const middle = await toScreen(page, c.x + c.w / 2, c.y + c.h / 2);
    await page.mouse.dblclick(middle.x, middle.y);
    expect(await opened(page)).toHaveLength(3);

    // Saved as format 8, with the picture stored like any other.
    await expect(page.locator(".save-state")).toHaveText("Saved", { timeout: 8000 });
    const saved = await savedDoc(page);
    expect(saved.version).toBe(17);
    expect(saved.items[0]).toMatchObject({ type: "link", url: YT, title: "Never Gonna Give You Up" });
    expect(saved.items[0].preview).toMatch(/^[0-9a-f]{64}\.png$/);
  });

  test("a fic page gives its title; offline still makes a card that opens", async ({ page }) => {
    await open(page);
    const cover = await dataPicture(page, "#7b5bd5");
    await setFakes(page, {
      [FIC]: { text: `<html><head><title>Wrong</title><meta property="og:title" content="The Moonlit Bakery - Chapter 4"><meta property="og:image" content="${cover}"></head><body></body></html>` },
    });
    await pasteText(page, FIC);
    await expect.poll(async () => (await items(page))[0]?.title).toBe("The Moonlit Bakery - Chapter 4");

    // Offline (no pretend answer): the card shows the address and says why.
    await pasteText(page, "https://example.com/somewhere");
    await expect(page.locator("#toast")).toContainText("Couldn't get this link's title");
    const all = await items(page);
    expect(all[1]).toMatchObject({ type: "link", title: "example.com/somewhere" });
    expect(all[1]).not.toHaveProperty("preview");
  });

  test("+ Add > Link asks for an address and adds https:// when it is left out", async ({ page }) => {
    await open(page);
    await page.evaluate(() => (window as any).whitey.ui.showAddSheet());
    await page.locator(".sheet-tile", { hasText: "Link" }).click();
    await page.locator("dialog .ask-input").fill("archiveofourown.org/works/123");
    await page.locator("dialog button.primary").click();
    await expect.poll(async () => (await items(page))[0]?.url).toBe(FIC);
  });

  test("text that only mentions an address stays text", async ({ page }) => {
    await open(page);
    await pasteText(page, "watch this later: https://youtu.be/dQw4w9WgXcQ");
    await expect.poll(async () => (await items(page)).length).toBe(1);
    expect((await items(page))[0].type).toBe("text");
  });
});

test.describe("links on notes", () => {
  test("a note gets a link from the selection bar; its corner button opens it; Remove takes it off", async ({ page }) => {
    await open(page, [{ id: "n1", type: "note", x: -200, y: -100, w: 220, h: 140, text: "Chapter 4 playlist", color: "#fff1a6", fontSize: 18 }]);
    await page.evaluate(() => {
      const ed = (window as any).whitey.editor;
      ed.setTool("lasso");
      ed.select(["n1"]);
    });
    await page.locator("#contextbar .link-btn").click();
    await page.locator(".link-menu .link-input").fill("open.spotify.com/playlist/abc");
    await page.keyboard.press("Enter");
    expect((await items(page))[0].link).toBe("https://open.spotify.com/playlist/abc");
    await expect(page.locator("#contextbar .open-link")).toBeVisible();

    const corner = await toScreen(page, 20, -100);
    corner.x -= 20;
    corner.y += 20;
    await page.keyboard.press("Escape");
    await page.mouse.click(corner.x, corner.y);
    expect(await opened(page)).toEqual(["https://open.spotify.com/playlist/abc"]);

    // Ctrl+K opens the link box for the selected note.
    await page.evaluate(() => (window as any).whitey.editor.select(["n1"]));
    await page.keyboard.press("Control+k");
    await page.locator(".link-menu .link-remove").click();
    expect((await items(page))[0]).not.toHaveProperty("link");
  });
});

test.describe("pictures: flip and see-through", () => {
  test("Flip mirrors a picture, See-through fades it, and notes never flip on their own", async ({ page }) => {
    await open(page, [{ id: "n1", type: "note", x: 400, y: 200, w: 220, h: 140, text: "words", color: "#fff1a6", fontSize: 18 }]);
    await pastePicture(page);
    await expect.poll(async () => (await items(page)).length).toBe(2);
    const pic = (await items(page)).find((i) => i.type === "image");
    expect(await selection(page)).toEqual([pic.id]);

    await page.locator("#contextbar button", { hasText: "Flip" }).click();
    await page.locator(".popover .menu-item", { hasText: "Flip left to right" }).click();
    expect((await items(page)).find((i) => i.id === pic.id)).toMatchObject({ flipX: true, x: pic.x });
    await page.keyboard.press("Shift+V");
    expect((await items(page)).find((i) => i.id === pic.id)).toMatchObject({ flipX: true, flipY: true });

    await page.locator("#contextbar button", { hasText: "See-through" }).click();
    await page.locator('.opacity-menu .opacity-step[data-opacity="0.5"]').click();
    expect((await items(page)).find((i) => i.id === pic.id).opacity).toBe(0.5);

    // The picture really is mirrored on screen: its left half is now red.
    await page.keyboard.press("Escape");
    const p = (await items(page)).find((i) => i.id === pic.id);
    const left = await toScreen(page, p.x + p.w * 0.25, p.y + p.h / 2);
    const color = await page.evaluate(([x, y]) => (window as any).whitey.renderer.pixelAt(x, y) as string, [left.x, left.y] as const);
    const [r, , b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
    expect(r).toBeGreaterThan(b);

    // A note on its own keeps its words readable: no Flip button, and Shift+H says why.
    await page.evaluate(() => (window as any).whitey.editor.select(["n1"]));
    await expect(page.locator("#contextbar button", { hasText: "Flip" })).toHaveCount(0);
    await page.keyboard.press("Shift+H");
    await expect(page.locator("#toast")).toContainText("don't flip");

    await expect(page.locator(".save-state")).toHaveText("Saved", { timeout: 8000 });
    const saved = await savedDoc(page);
    expect(saved.items.find((i: any) => i.id === pic.id)).toMatchObject({ flipX: true, flipY: true, opacity: 0.5 });
  });
});

test.describe("picture controls on a phone", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 640 } });

  test("Flip and See-through fit before scrolling, and picture changes survive reopening", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("whitey.e2e.mobile", "1"));
    await open(page);
    await pastePicture(page);
    const bar = page.locator("#contextbar.as-dock");
    const fade = bar.getByRole("button", { name: "See-through" });
    await expect(fade).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    for (const width of [320, 360, 393]) {
      await page.setViewportSize({ width, height: 640 });
      const row = bar.locator(".dock-scroll");
      await expect(row).toHaveJSProperty("scrollLeft", 0);
      for (const name of ["Rotate", "Flip", "See-through", "Add a link", "Done"]) {
        await expect(bar.getByRole("button", { name, exact: true })).toBeInViewport({ ratio: 1 });
      }
    }
    await page.setViewportSize({ width: 360, height: 640 });
    await fade.tap();
    await page.locator('.opacity-menu .opacity-step[data-opacity="0.5"]').tap();
    await expect(fade).toHaveAttribute("data-badge", "50");
    await bar.getByRole("button", { name: "Flip", exact: true }).tap();
    await page.locator(".popover .menu-item", { hasText: "Flip left to right" }).tap();
    await bar.getByRole("button", { name: "Done" }).tap();
    await expect.poll(async () => (await savedDoc(page))?.items[0], { timeout: 8000 }).toMatchObject({ flipX: true, opacity: 0.5 });
    await page.reload();
    await expect(page.locator(".save-state")).toHaveText(/Saved/);
    expect((await items(page))[0]).toMatchObject({ flipX: true, opacity: 0.5 });
  });
});
