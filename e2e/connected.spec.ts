import { expect, test, type Page } from "@playwright/test";

async function setup(p: Page, phone = false) {
  await p.addInitScript((phone) => {
    if (localStorage.getItem("whitey.workspace")) return;
    const save = (key: string, value: unknown) => localStorage.setItem("whitey." + key, JSON.stringify(value));
    const view = { x: 0, y: 0, zoom: 1 };
    const note = {
      id: "a",
      type: "note",
      x: 160,
      y: 180,
      w: 150,
      h: 110,
      text: "Study",
      color: "#ffeaa8",
      fontSize: 18,
    };
    const frame = {
      id: "f",
      type: "shape",
      kind: "rect",
      x1: 80,
      y1: 110,
      x2: 570,
      y2: 370,
      width: 2,
      color: "#7153be",
      fill: false,
      frame: "Station",
    };
    if (phone) localStorage.setItem("whitey.e2e.mobile", "1");
    save("settings", { tourDone: true });
    save("tabs", {
      version: 1,
      active: "main",
      tabs: [
        { id: "main", name: "Sketchbook" },
        { id: "ref2", name: "Colour study" },
      ],
      closed: [{ id: "past", name: "Closed secret", closedAt: Date.now() }],
    });
    save("workspace", { format: "whitey", version: 17, view, items: [note] });
    save("board.ref2", {
      format: "whitey",
      version: 21,
      view,
      items: [
        frame,
        { ...note, frameId: "f", text: "☐ Midnight train\n☑ Map" },
        { ...note, id: "secret", frameId: "f", text: "Secret", hidden: true },
        { ...frame, id: "f2", frame: "Crowded", x1: 85, x2: 575 },
      ],
      spots: [{ id: "lake", name: "Lakeside", x: 250, y: 150, zoom: 1 }],
    });
  }, phone);
  await p.goto("/");
  await p.waitForFunction(() => (window as any).whitey?.editor.items.length === 1);
}
const btn = (p: Page, label: string) => p.locator("dialog").getByRole("button", { name: label, exact: true });
const read = (p: Page) =>
  p.evaluate(() => {
    const a = (window as any).whitey;
    return { id: a.tabs.active, view: a.editor.view, tool: a.editor.tool, items: a.editor.items };
  });
async function search(p: Page, q: string) {
  await p.keyboard.press("Control+f");
  await p.locator(".find-boards").click();
  await p.locator(".scope input").fill(q);
  await expect(p.locator(".scope-status")).not.toContainText("Checking");
}
test("a pin can bring an independent frame, but a changed or closed source cannot be placed", async ({ page: p }) => {
  await setup(p);
  await search(p, "Station");
  await p.locator(".scope-hit").click();
  await btn(p, "Pin").click();
  const bring = p.locator(".reference-pin").getByRole("button", { name: "Bring editable copy" });
  const before = await read(p);
  const source = () => p.evaluate(() => localStorage.getItem("whitey.board.ref2"));
  const saved = await source();
  await bring.click();
  await expect(p.locator(".section-review")).toContainText("1 hidden item");
  await btn(p, "Place on board").click();
  await btn(p, "Place copy").click();
  const copy = (await read(p)).items;
  expect(copy).toHaveLength(3);
  expect(copy[0]).toEqual(before.items[0]);
  expect(copy[2].text).toContain("Midnight train");
  expect(copy[2].id).not.toBe("a");
  expect(copy[2].frameId).toBe(copy[1].id);
  expect(await source()).toEqual(saved);
  await p.keyboard.press("Control+z");
  expect((await read(p)).items).toEqual(before.items);
  for (const mode of ["edited", "closed"] as const) {
    await bring.click();
    await btn(p, "Place on board").click();
    await expect(btn(p, "Place copy")).toBeEnabled();
    await p.evaluate(async mode => {
      const app = (window as any).whitey;
      if (mode === "closed") await app.closeTab("ref2");
      else {
        const key = "whitey.board.ref2";
        localStorage.setItem(key, localStorage.getItem(key)!.replace("Midnight train", "Revised title"));
      }
    }, mode);
    await btn(p, "Place copy").click();
    await expect(p.locator(".placement-stage")).toBeHidden();
    expect((await read(p)).items).toEqual(before.items);
  }
});

test("search, pin, clip, undo and privately share a detail", async ({ page: p }) => {
  await setup(p);
  await search(p, "secret");
  await expect(p.locator(".scope-list")).toBeEmpty();
  await p.locator(".scope input").fill("midnight");
  await btn(p, "Unchecked").click();
  await p.locator(".scope-hit").click();
  await expect(p.locator(".sample canvas")).toBeVisible();
  expect((await read(p)).id).toBe("main");
  await btn(p, "Pin").click();
  const pin = p.locator(".reference-pin");
  await expect(pin.locator("canvas")).toBeVisible();
  const original = await pin.locator("canvas").evaluate((c: HTMLCanvasElement) => c.width);
  await pin.getByTitle("Zoom reference in").click();
  await pin.getByTitle("Clip", { exact: true }).click();
  const rect = (await p.locator(".crop-paper").boundingBox())!;
  await p.mouse.move(rect.x + rect.width * 0.12, rect.y + rect.height * 0.23);
  await p.mouse.down();
  await p.mouse.move(rect.x + rect.width * 0.45, rect.y + rect.height * 0.8, { steps: 5 });
  await p.mouse.up();
  await p.getByText("Link to source").click();
  await btn(p, "Place copy").click();
  await expect.poll(async () => (await read(p)).items.length).toBe(2);
  const clip = (await read(p)).items[1];
  expect(clip).toMatchObject({ type: "image", opacity: 0.38, jump: { board: "ref2", kind: "frame", id: "f" } });
  expect(clip.crop).toBeUndefined();
  const saved = await p.evaluate(async () => {
    const a = (window as any).whitey;
    await a.saveCopy();
    const json = JSON.parse(localStorage.getItem("whitey.files")!)["whiteboard.whitey"];
    const copy = JSON.parse(json);
    const image = new Image();
    image.src = "data:image/png;base64," + copy.assets[copy.items[1].src];
    await image.decode();
    return { json, pixels: image.naturalWidth };
  });
  expect(saved.json).not.toMatch(/ref2|Station|Midnight|Secret|Colour study/);
  expect(saved.pixels).toBeGreaterThan(original * 0.3);
  expect(saved.pixels).toBeLessThan(original * 0.36);
  await p.keyboard.press("Control+z");
  expect((await read(p)).items).toHaveLength(1);
  await p.keyboard.press("Control+y");
  await pin.getByTitle("Go to source").click();
  await expect.poll(async () => (await read(p)).id).toBe("ref2");
  await p.evaluate(() => {
    const ed = (window as any).whitey.editor;
    ed.patchItem("f", (it: any) => ({ ...it, frame: "Renamed" }), "Rename");
  });
  await expect(pin.locator("strong")).toHaveText("Renamed");
  await p.evaluate(() => {
    const ed = (window as any).whitey.editor;
    ed.commit(
      ed.items.filter((it: any) => it.id !== "f"),
      "Delete",
    );
  });
  await expect(pin.locator("canvas")).toHaveCount(0);
  await expect(pin).toContainText("Source unavailable");
  await pin.getByTitle("Close reference").click();
});
test("link to a Spot, restore on restart, return to exact tool and view, handle a closed board", async ({
  page: p,
}) => {
  await setup(p);
  await p.evaluate(() => {
    const ed = (window as any).whitey.editor;
    ed.setTool("lasso");
    ed.select(["a"]);
  });
  await p.locator("#contextbar .link-btn").click();
  await p.locator(".other-board").click();
  await p.locator(".scope-hit").filter({ hasText: "Lakeside" }).click();
  await p.evaluate(async () => {
    await (window as any).whitey.autosaver.flush();
  });
  await p.reload();
  await p.waitForFunction(() => (window as any).whitey?.editor.items[0]?.jump?.board === "ref2");
  await p.evaluate(() => {
    const ed = (window as any).whitey.editor;
    ed.setTool("lasso");
    ed.select(["a"]);
    ed.setView({ x: 42, y: -19, zoom: 0.93 });
  });
  const before = await read(p);
  await p.getByText("Go to place", { exact: true }).click();
  await expect.poll(async () => (await read(p)).id).toBe("ref2");
  await p.evaluate(() => (window as any).whitey.editor.setTool("pen"));
  await p.locator(".board-back").click();
  await expect.poll(() => read(p)).toEqual(before);
  await p.evaluate(async () => {
    const a = (window as any).whitey;
    await a.closeTab("ref2");
    a.editor.select(["a"]);
  });
  await p.getByText("Go to place", { exact: true }).click();
  await btn(p, "Remove link").click();
  expect((await read(p)).items[0].jump).toBeUndefined();
});
test("larger phone text keeps the full frame name next to its count", async ({ page: p }) => {
  await p.setViewportSize({ width: 360, height: 716 });
  await setup(p, true);
  // Phone text scaling can make a label wider than its canvas measurement.
  await p.addStyleTag({ content: ".semantic-titles button { font-size: 16px } .semantic-titles small { font-size: 14px }" });
  await p.evaluate(() => {
    const ed = (window as any).whitey.editor;
    const frame = { type: "shape", kind: "rect", x1: 100, x2: 1300, width: 2, color: "#7153be", fill: false };
    const titles = ["Talk plan", "Telescope view", "Draw the rings"];
    ed.commit(titles.flatMap((name, i) => {
      const y = 760 + i * 450;
      const id = "frame" + i;
      return [{ ...frame, id, frame: name, y1: y, y2: y + 160 }, { ...ed.items[0], id: "note" + i, y, frameId: id }];
    }), "Add frames");
    ed.setView({ x: 0, y: 0, zoom: 0.25 });
  });
  const labels = p.locator(".semantic-titles button");
  await expect(labels).toHaveCount(3);
  await expect(labels.locator("small:visible")).toHaveCount(3);
  const clipped = await labels.locator("span").evaluateAll(names => names.filter(el =>
    el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight + 1 ||
    el.getBoundingClientRect().height > el.parentElement!.getBoundingClientRect().height
  ).map(el => el.textContent));
  expect(clipped).toEqual([]);
});

test("semantic titles focus without moving artwork and mobile previews fit", async ({ page: p }) => {
  await p.setViewportSize({ width: 320, height: 640 });
  await setup(p, true);
  await search(p, "station");
  await p.locator(".scope-hit").click();
  await expect(p.locator(".sample canvas")).toBeVisible();
  for (const [width, height] of [
    [320, 640],
    [640, 320],
    [390, 780],
  ]) {
    await p.setViewportSize({ width, height });
    expect(await p.locator("dialog").evaluate((el) => el.scrollWidth <= el.clientWidth)).toBeTruthy();
  }
  await btn(p, "Go to place").click();
  await expect.poll(async () => (await read(p)).id).toBe("ref2");
  await p.evaluate(() => {
    const ed = (window as any).whitey.editor;
    ed.stopGlide();
    ed.setView({ x: -200, y: -750, zoom: 0.2 });
  });
  const before = await read(p);
  const labels = p.locator(".semantic-titles button");
  await expect(labels).toHaveCount(1);
  await labels.click();
  await expect.poll(async () => (await read(p)).view.zoom).toBeGreaterThan(0.4);
  await p.locator(".board-back").click();
  await expect.poll(() => read(p)).toEqual(before);
});

test("only open tabs, including unsaved changes, are indexed and obsolete results are discarded", async ({
  page: p,
}) => {
  await setup(p);
  await p.evaluate(() => {
    const a = (window as any).whitey;
    const data = JSON.parse(localStorage.getItem("whitey.board.ref2")!);
    const pending = { ...data, items: [{ ...data.items[1], frameId: undefined, text: "Unsaved ticket" }] };
    a.sessions.set("ref2", { unsaved: JSON.stringify(pending) });
    (window as any).reads = [];
    const load = a.platform.loadWorkspace.bind(a.platform);
    a.platform.loadWorkspace = async (id: string) => {
      (window as any).reads.push(id);
      return load(id);
    };
    for (let i = 2; i < 30; i++) {
      const id = "tab" + i;
      a.tabs.tabs.push({ id, name: "Train " + i });
      localStorage.setItem(
        "whitey.board." + id,
        JSON.stringify({ ...data, items: [{ ...pending.items[0], text: "Station " + i }] }),
      );
    }
  });
  await search(p, "ticket");
  await expect(p.locator(".scope-hit")).toContainText("Unsaved ticket");
  await p.locator(".scope input").fill("midnight");
  await expect(p.locator(".scope-list")).toBeEmpty();
  await p.locator(".scope input").fill("station 29");
  await expect(p.locator(".scope-hit")).toHaveCount(1);
  expect(await p.evaluate(() => (window as any).reads)).toEqual(
    Array.from({ length: 28 }, (_, i) => "tab" + (i + 2)),
  );
  await p.keyboard.press("Escape");
  await expect(p.locator("dialog")).not.toBeVisible();
  expect((await read(p)).id).toBe("main");
});

test("a wrapped desktop toolbar cannot cover a pinned reference at high scaling", async ({ page: p }) => {
  await setup(p);
  await search(p, "station");
  await p.locator(".scope-hit").click();
  await btn(p, "Pin").click();
  const pin = p.locator(".reference-pin");
  for (const [width, height] of [[640, 512], [768, 600], [1280, 800], [1441, 900]]) {
    await p.setViewportSize({ width, height });
    await expect.poll(() => p.evaluate(() => {
      const bar = document.querySelector("#toolbar")!.getBoundingClientRect();
      const header = document.querySelector(".reference-pin header")!.getBoundingClientRect();
      return header.top - bar.bottom;
    })).toBeGreaterThan(0);
    if (width >= 1280) {
      expect((await p.locator("#toolbar").boundingBox())!.height).toBeLessThan(70);
      expect((await p.locator(".palette-switch").boundingBox())!.width).toBeGreaterThanOrEqual(24);
    }
    await pin.getByTitle("Collapse reference").click();
    await pin.getByTitle("Expand reference").click();
  }
});

test("a pin is private during presentations and disappears when its tab closes", async ({ page: p }) => {
  await setup(p);
  await search(p, "station");
  await p.locator(".scope-hit").click();
  await btn(p, "Pin").click();
  const pin = p.locator(".reference-pin");
  await expect(pin.locator("canvas")).toBeVisible();
  await pin.getByTitle("Collapse reference").click();
  await expect(pin.locator("canvas")).toBeHidden();
  await pin.getByTitle("Expand reference").click();
  await p.evaluate(() => (document.documentElement.dataset.presenting = "true"));
  await expect(pin).toBeHidden();
  await p.evaluate(() => delete document.documentElement.dataset.presenting);
  await expect(pin).toBeVisible();
  await p.evaluate(() => (window as any).whitey.closeTab("ref2"));
  await expect(pin).toHaveCount(0);
});

test.describe("Phone reference controls", () => {
  test.use({ hasTouch: true });
  test("pin, Back and board switcher stay separate on either edge after rotating", async ({ page: p }) => {
    await p.setViewportSize({ width: 360, height: 732 });
    await setup(p, true);
    await search(p, "Station");
    await p.locator(".scope-hit").tap();
    await btn(p, "Pin").tap();
    const pin = p.locator(".reference-pin");
    await pin.getByTitle("Go to source").tap();
    await expect(p.locator(".board-back")).toBeVisible();
    await expect(pin.locator("canvas")).toBeVisible();
    for (const [width, height] of [
      [320, 610],
      [360, 732],
      [640, 320],
      [390, 780],
    ]) {
      await p.setViewportSize({ width, height });
      for (let side = 0; side < 2; side++) {
        await expect
          .poll(() =>
            p.evaluate(() => {
              const areas = [".reference-pin", ".appbar .boards-btn", ".board-back", ".dock"].map((s) =>
                document.querySelector(s)!.getBoundingClientRect(),
              );
              return areas.every(
                (a, i) =>
                  a.top >= 0 &&
                  a.left >= 0 &&
                  a.right <= innerWidth &&
                  a.bottom <= innerHeight &&
                  areas
                    .slice(i + 1)
                    .every((b) => b.right <= a.left || a.right <= b.left || b.bottom <= a.top || a.bottom <= b.top),
              );
            }),
          )
          .toBe(true);
        await pin.getByTitle("Switch side").tap();
      }
    }
    await p.locator(".board-back").tap();
    await expect.poll(async () => (await read(p)).id).toBe("main");
    await pin.getByTitle("Clip", { exact: true }).tap();
    const link = p.getByRole("checkbox", { name: "Link to source" });
    await link.tap();
    await expect(link).toBeChecked();
    await btn(p, "Place copy").tap();
    await expect.poll(async () => (await read(p)).items[1]?.jump?.board).toBe("ref2");
  });
});

async function library(p: Page) {
  await p.getByRole("button", { name: "Menu", exact: true }).click();
  await p.locator(".main-menu").getByText("Boards & backups", { exact: true }).click();
  await p.locator(".main-menu").getByText("Organize boards", { exact: true }).click();
  await expect(p.locator(".library")).toBeVisible();
}
test("collections and stars stay on this device through rename, close and reopen", async ({ page: p }) => {
  await setup(p);
  const original = await read(p);
  await library(p);
  await btn(p, "Star Colour study").click();
  await expect(p.locator(".lib-go strong").first()).toHaveText("Colour study");
  await btn(p, "Set collection for Colour study").click();
  await p.getByLabel("Collection name").fill("Field   guide");
  await btn(p, "Done").click();
  await p.getByLabel("Collection filter").selectOption("Field guide");
  await expect(p.locator(".lib-go")).toHaveCount(1);
  await btn(p, "Close").click();
  expect(await read(p)).toEqual(original);
  await expect
    .poll(() => p.evaluate(() => JSON.parse(localStorage.getItem("whitey.settings")!).boardLabels?.ref2?.collection))
    .toBe("Field guide");
  await p.evaluate(async () => {
    const a = (window as any).whitey;
    a.renameTab("ref2", "Station study");
    await a.closeTab("ref2");
    await a.reopenTab("ref2");
  });
  await p.reload();
  await p.waitForFunction(() => !!(window as any).whitey?.editor);
  await library(p);
  await btn(p, "Starred").click();
  await expect(p.locator(".lib-go")).toHaveCount(1);
  await expect(p.locator(".lib-go strong")).toHaveText("Station study");
  await expect(p.locator(".lib-go small")).toContainText("Field guide");
  await btn(p, "Set collection for Station study").click();
  await btn(p, "Remove from collection").click();
  await expect(p.getByLabel("Collection filter")).toBeHidden();
  await btn(p, "Star Station study").click();
  await expect(p.locator(".lib-go")).toHaveCount(0);
});
test("backlinks find real visible sources, jump and return, and disappear on close", async ({ page: p }) => {
  await setup(p);
  await p.evaluate(async () => {
    const a = (window as any).whitey,
      ed = a.editor;
    const note = { ...ed.items[0], jump: { kind: "spot", id: "lake", board: "ref2" } };
    ed.commit(
      [
        note,
        { ...note, id: "h", text: "Private address", hidden: true },
        { ...note, id: "f", text: "Scene 2", jump: { kind: "frame", id: "f", board: "ref2" } },
      ],
      "Link",
    );
    await a.switchTab("ref2");
    ed.setView({ x: 32, y: 61, zoom: 0.82 });
  });
  const before = await read(p);
  await library(p);
  await btn(p, "Backlinks").click();
  const hits = p.locator(".library .scope-hit");
  await expect(hits).toHaveCount(2);
  await expect(p.locator(".library")).not.toContainText("Private address");
  await p.getByLabel("Filter backlinks").fill("Lakeside");
  await expect(hits).toHaveCount(1);
  await expect(hits).toContainText("Study");
  await hits.click();
  await expect.poll(async () => (await read(p)).id).toBe("main");
  await p.locator(".board-back").click();
  await expect.poll(() => read(p)).toEqual(before);
  await p.evaluate(async () => await (window as any).whitey.closeTab("main"));
  await library(p);
  await btn(p, "Backlinks").click();
  await expect(p.locator(".library .scope-status")).toContainText("No links");
  await expect(hits).toHaveCount(0);
});
test("board filters stay reachable on a small phone and a stale backlink read cannot repaint the list", async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 320, height: 600 });
  await setup(p, true);
  await p.evaluate(() => {
    const a = (window as any).whitey;
    a.editor.setSpots([{ id: "here", name: "Home", x: 0, y: 0, zoom: 1 }]);
    a.platform.loadWorkspace = async () =>
      new Promise((resolve) => ((window as any).ready = () => resolve({ main: null })));
  });
  await library(p);
  await btn(p, "Backlinks").click();
  await p.waitForFunction(() => typeof (window as any).ready === "function");
  await btn(p, "Boards").click();
  await p.evaluate(() => (window as any).ready());
  await expect(p.locator(".lib-go")).toHaveCount(2);
  await btn(p, "Set collection for Sketchbook").click();
  await p.getByLabel("Collection name").fill("Early morning at the mountain station");
  await btn(p, "Done").click();
  for (const [width, height] of [
    [320, 600],
    [640, 320],
  ]) {
    await p.setViewportSize({ width, height });
    await expect(p.locator(".library")).toBeVisible();
    expect(await p.locator(".library").evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await expect(btn(p, "Close")).toBeInViewport();
  }
  await btn(p, "Close").click();
});
