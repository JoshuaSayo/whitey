import { expect, test, type Page } from "@playwright/test";

// v0.1.12: hold to straighten, alignment guides, turning and recoloring with the
// lasso, the highlighter and My pens, hide and lock in Layers, Spots, Present and
// the board background. Real editor in Chromium with the browser stand-in.

const note = (id: string, text: string, x: number, y: number, color = "lemon") => ({ id, type: "note", x, y, w: 200, h: 120, text, color, fontSize: 18 });
const ink = (id: string, x: number, y: number) => ({
  id,
  type: "stroke",
  color: "#26262e",
  width: 3,
  pressure: false,
  points: [x, y, 0.5, x + 60, y + 15, 0.5, x + 120, y, 0.5],
});
const doc = (items: object[], extra: object = {}) => ({
  format: "whitey",
  version: 4,
  items,
  view: { x: -640, y: -400, zoom: 1 },
  meta: { created: "2026-12-01T00:00:00.000Z", modified: "2026-12-01T00:00:00.000Z", app: "0.1.11" },
  ...extra,
});

async function open(page: Page, items: object[] = [], extra: object = {}, settings: object = { tourDone: true }) {
  await page.addInitScript(
    ([d, s]) => {
      if (sessionStorage.getItem("e2e-seeded")) return;
      sessionStorage.setItem("e2e-seeded", "1");
      localStorage.setItem("whitey.settings", JSON.stringify(s));
      localStorage.setItem("whitey.workspace", JSON.stringify(d));
    },
    [doc(items, extra), settings] as const,
  );
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText(/Saved|New board/);
}

const items = (page: Page) => page.evaluate(() => (window as any).whitey.editor.items as any[]);
const view = (page: Page) => page.evaluate(() => (window as any).whitey.editor.view as { x: number; y: number; zoom: number });
const savedDoc = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("whitey.workspace") ?? "null"));
const settings = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("whitey.settings") ?? "{}"));
/** Board point → screen point (the board starts with (-640, -400) at the top left, zoom 1). */
const S = (x: number, y: number) => ({ x: x + 640, y: y + 400 });

/** Draw through screen points with a little wobble, like a hand would. */
async function scribble(page: Page, pts: [number, number][], hold = 0) {
  await page.mouse.move(pts[0][0], pts[0][1]);
  await page.mouse.down();
  let n = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1];
    const [bx, by] = pts[i];
    for (let k = 1; k <= 12; k++) {
      const wob = ((n++ * 7919) % 5) - 2;
      await page.mouse.move(ax + ((bx - ax) * k) / 12 + wob * 0.6, ay + ((by - ay) * k) / 12 - wob * 0.6);
    }
  }
  if (hold) await page.waitForTimeout(hold);
  await page.mouse.up();
}

const BOX: [number, number][] = [
  [700, 300],
  [950, 304],
  [948, 480],
  [702, 476],
  [700, 302],
];

test.describe("hold to straighten", () => {
  test("a rough box held at the end becomes a clean rectangle, and undo brings back nothing", async ({ page }) => {
    await open(page);
    await page.keyboard.press("p");
    await scribble(page, BOX, 900);
    const it = (await items(page)).at(-1);
    expect(it).toMatchObject({ type: "shape", kind: "rect", color: "#26262e" });
    expect(Math.abs(it.x2 - it.x1 - 250)).toBeLessThan(12);
    expect(it.rot).toBeUndefined();
    await page.keyboard.press("Control+z");
    expect(await items(page)).toHaveLength(0);
  });

  test("without holding it stays ink, and it can be switched off in My pens", async ({ page }) => {
    await open(page);
    await page.keyboard.press("p");
    await scribble(page, BOX);
    expect((await items(page)).at(-1).type).toBe("stroke");

    await page.locator('[data-tour="pen"]').click(); // second tap opens My pens
    const menu = page.locator(".pens-menu");
    await expect(menu).toBeVisible();
    await menu.locator('[data-menu="straighten"]').click();
    expect(await page.evaluate(() => (window as any).whitey.editor.straighten)).toBe(false);
    await expect.poll(async () => (await settings(page)).straighten).toBe(false);
    await scribble(page, BOX.map(([x, y]) => [x - 400, y + 120] as [number, number]), 900);
    expect((await items(page)).at(-1).type).toBe("stroke");
  });

  test("a held line follows the pen after it straightens", async ({ page }) => {
    await open(page);
    await page.keyboard.press("p");
    await page.mouse.move(400, 500);
    await page.mouse.down();
    for (let i = 1; i <= 20; i++) await page.mouse.move(400 + i * 15, 500 + (i % 2));
    await page.waitForTimeout(900);
    await page.mouse.move(760, 560, { steps: 4 });
    await page.mouse.up();
    const it = (await items(page)).at(-1);
    expect(it).toMatchObject({ type: "shape", kind: "line" });
    expect(Math.round(it.x2 + 640)).toBe(760);
    expect(Math.round(it.y2 + 400)).toBe(560);
  });
});

test.describe("highlighter and My pens", () => {
  test("M picks the highlighter with its own color; strokes are see-through highlights", async ({ page }) => {
    await open(page, [note("n", "Hana", -300, -200)]);
    await page.keyboard.press("m");
    await expect(page.locator('[data-tour="highlighter"]')).toHaveAttribute("aria-pressed", "true");
    // Its own color: Honey, while the pen stays Ink.
    await expect(page.locator('#palette-inline [data-color="#d9a514"]')).toHaveAttribute("aria-pressed", "true");
    await page.mouse.move(S(-290, -170).x, S(-290, -170).y);
    await page.mouse.down();
    await page.mouse.move(S(-120, -170).x, S(-120, -170).y, { steps: 8 });
    await page.mouse.up();
    const hl = (await items(page)).at(-1);
    expect(hl).toMatchObject({ type: "stroke", highlight: true, pressure: false, color: "#d9a514" });
    expect(hl.width).toBe(20); // medium highlighter at 100%
    await page.keyboard.press("p");
    await expect(page.locator('#palette-inline [data-color="#26262e"]')).toHaveAttribute("aria-pressed", "true");
    // Layers calls it a Highlight.
    await page.locator('[data-tour="layers"]').click();
    await expect(page.locator(".layer-row").first()).toContainText("Highlight");
  });

  test("1, 2, 3 switch to saved pens; Save here keeps the pen in hand, after a restart too", async ({ page }) => {
    await open(page);
    await page.keyboard.press("3");
    await expect(page.locator('[data-tour="highlighter"]')).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("1");
    await expect(page.locator('[data-tour="pen"]')).toHaveAttribute("aria-pressed", "true");
    // Ocean, bold, saved as pen 2.
    await page.locator('#palette-inline [data-color="#2e7bd6"]').click();
    await page.locator('#palette-inline [data-width="2"]').click();
    await page.locator('[data-tour="pen"]').click();
    await page.locator(".pens-menu .pen-row").nth(1).locator(".pen-save").click();
    await expect(page.locator(".pens-menu .pen-use").nth(1)).toContainText("Ocean, bold");
    await expect.poll(async () => (await settings(page)).favorites?.[1]).toEqual({ tool: "pen", color: "#2e7bd6", widthIndex: 2 });
    await page.reload();
    await page.keyboard.press("1");
    await page.keyboard.press("2");
    const ed = await page.evaluate(() => ({ c: (window as any).whitey.editor.color, w: (window as any).whitey.editor.widthIndex }));
    expect(ed).toEqual({ c: "#2e7bd6", w: 2 });
  });
});

test.describe("alignment guides", () => {
  test("a dragged note lines up with its neighbor and shows a pink guide; Alt moves freely", async ({ page }) => {
    await open(page, [note("a", "Ch. 1", -300, -200), note("b", "Ch. 2", 0, 100)]);
    await page.keyboard.press("l");
    // Drag b so its left edge ends 4px right of a's left edge.
    const from = S(100, 160);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x - 100, from.y + 20, { steps: 5 });
    await page.mouse.move(from.x - 296, from.y + 40, { steps: 5 });
    const live = await page.evaluate(() => (window as any).whitey.editor.live.guides);
    expect(live.some((g: any) => g.axis === "x" && Math.abs(g.at - -300) < 0.01)).toBe(true);
    await page.mouse.up();
    let b = (await items(page)).find((i) => i.id === "b");
    expect(b.x).toBeCloseTo(-300, 5);
    expect(await page.evaluate(() => (window as any).whitey.editor.live.guides)).toBeUndefined();

    // With Alt held, the same move doesn't snap. (Waiting first, so the second press isn't a double-tap.)
    await page.keyboard.press("Control+z");
    await page.waitForTimeout(500);
    await page.keyboard.down("Alt");
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x - 296, from.y + 40, { steps: 8 });
    await page.mouse.up();
    await page.keyboard.up("Alt");
    b = (await items(page)).find((i) => i.id === "b");
    expect(b.x).toBeCloseTo(-296, 0);
  });
});

test.describe("rotate and recolor with the lasso", () => {
  test("Rotate turns a quarter, the round handle turns freely with snapping, and turns are saved", async ({ page }) => {
    await open(page, [note("n", "Villain", -100, -60)]);
    await page.keyboard.press("l");
    await page.mouse.click(S(0, 0).x, S(0, 0).y);
    const bar = page.locator("#contextbar");
    await bar.getByRole("button", { name: "Rotate" }).click();
    let n = (await items(page))[0];
    expect(n.rot).toBeCloseTo(Math.PI / 2, 5);
    // Its center stays put.
    expect(n.x + n.w / 2).toBeCloseTo(0, 5);

    // Drag the handle under the selection box about 44° more: it snaps to 135°.
    const sb = await page.evaluate(() => (window as any).whitey.renderer.selectionScreenBox());
    const cx = (sb.minX + sb.maxX) / 2;
    const cy = (sb.minY + sb.maxY) / 2;
    const hy = sb.maxY + 26;
    await page.mouse.move(cx, hy);
    await page.mouse.down();
    const r = hy - cy;
    const a = Math.PI / 2 + (44 * Math.PI) / 180;
    await page.mouse.move(cx + r * Math.cos(a), cy + r * Math.sin(a), { steps: 6 });
    await expect.poll(() => page.evaluate(() => (window as any).whitey.editor.live.angle?.deg)).toBe(135);
    await page.mouse.up();
    n = (await items(page))[0];
    expect(n.rot).toBeCloseTo((135 * Math.PI) / 180, 5);
    await expect(page.locator(".save-state")).toHaveText("Saved", { timeout: 8000 });
    expect((await savedDoc(page)).items[0].rot).toBeCloseTo((135 * Math.PI) / 180, 4);
    await page.keyboard.press("Control+z");
    expect((await items(page))[0].rot).toBeCloseTo(Math.PI / 2, 5);
  });

  test("Color recolors the selected drawing", async ({ page }) => {
    await open(page, [ink("k", -60, 0)]);
    await page.keyboard.press("l");
    await page.mouse.click(S(0, 15).x, S(0, 15).y - 7);
    const bar = page.locator("#contextbar");
    await expect(bar.getByRole("button", { name: "Color" })).toBeVisible();
    await bar.getByRole("button", { name: "Color" }).click();
    await page.locator('.popover [data-recolor="#3b9a5e"]').click();
    expect((await items(page))[0].color).toBe("#3b9a5e");
  });
});

test.describe("hide and lock in Layers", () => {
  test("the eye hides a layer from the board, selection and export; the lock lets her trace over it", async ({ page }) => {
    await open(page, [note("ref", "Reference", -200, -100), ink("k", -150, 200)]);
    await page.locator('[data-tour="layers"]').click();
    const rows = page.locator(".layer-row");
    await expect(rows).toHaveCount(2);
    // Rows are top first: the ink, then the note.
    await rows.nth(1).locator(".layer-lock").click();
    expect((await items(page)).find((i) => i.id === "ref").locked).toBe(true);
    await expect(rows.nth(1)).toHaveClass(/is-locked/);

    // On the board, a tap on the locked note selects nothing and a drag doesn't move it.
    await page.keyboard.press("l");
    const p = S(-100, -40);
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    await page.mouse.move(p.x + 80, p.y + 80, { steps: 4 });
    await page.mouse.up();
    expect((await items(page)).find((i) => i.id === "ref").x).toBe(-200);
    await page.keyboard.press("Control+a");
    expect(await page.evaluate(() => [...(window as any).whitey.editor.selection])).toEqual(["k"]);
    // Tapping the locked row explains why it doesn't select.
    await page.keyboard.press("Escape");
    await rows.nth(1).locator(".layer-name").click();
    await expect(page.locator("#toast")).toContainText("locked");

    // Hide the ink: it is no longer drawn or exported, and the eye shows it again.
    await rows.nth(0).locator(".layer-eye").click();
    expect((await items(page)).find((i) => i.id === "k").hidden).toBe(true);
    await expect(rows.nth(0)).toHaveClass(/is-hidden/);
    await rows.nth(0).locator(".layer-eye").click();
    expect((await items(page)).find((i) => i.id === "k").hidden).toBeUndefined();
    // Undo takes back show, then hide.
    await page.keyboard.press("Control+z");
    expect((await items(page)).find((i) => i.id === "k").hidden).toBe(true);
    await expect(page.locator(".save-state")).toHaveText("Saved", { timeout: 8000 });
    const saved = await savedDoc(page);
    expect(saved.items.find((i: any) => i.id === "ref").locked).toBe(true);
    expect(saved.items.find((i: any) => i.id === "k").hidden).toBe(true);
  });
});

test.describe("spots and presenting", () => {
  test("save a spot with a name, fly back to it, and keep it with the board", async ({ page }) => {
    await open(page, [note("c1", "Chapter 1", -100, -60), note("c2", "Chapter 2", 3000, 2000, "sky")]);
    await page.locator('[data-tour="spots"]').click();
    const menu = page.locator(".spots-menu");
    await expect(menu).toContainText("Save the place you are looking at");
    await menu.getByRole("button", { name: "Save this spot" }).click();
    await expect(menu.locator(".spot-name-input")).toBeFocused();
    await page.keyboard.type("Chapter 1");
    await page.keyboard.press("Enter");
    await expect(menu.locator(".spot-row")).toHaveCount(1);
    await expect(menu.locator(".spot-name")).toHaveText("Chapter 1");
    const home = await view(page);

    // Somewhere else, save a second spot, then fly back to the first.
    await page.keyboard.press("Escape");
    await page.evaluate(() => (window as any).whitey.editor.setView({ x: 2800, y: 1800, zoom: 1.5 }));
    await page.locator('[data-tour="spots"]').click();
    await menu.getByRole("button", { name: "Save this spot" }).click();
    await page.keyboard.type("Chapter 2");
    await page.keyboard.press("Enter");
    await menu.locator(".spot-go").first().click();
    await expect.poll(() => page.evaluate(() => (window as any).whitey.editor.gliding)).toBe(false);
    const back = await view(page);
    expect(back.x).toBeCloseTo(home.x, 1);
    expect(back.zoom).toBeCloseTo(home.zoom, 4);
    await expect(page.locator(".save-state")).toHaveText("Saved", { timeout: 8000 });
    expect((await savedDoc(page)).spots.map((s: any) => s.name)).toEqual(["Chapter 1", "Chapter 2"]);

    // Reorder and remove.
    await page.locator('[data-tour="spots"]').click();
    await menu.locator(".spot-row").nth(1).getByRole("button", { name: "Move up" }).click();
    await expect(menu.locator(".spot-name")).toHaveText(["Chapter 2", "Chapter 1"]);
    await menu.locator(".spot-row").nth(0).getByRole("button", { name: /Remove this spot/ }).click();
    await expect(menu.locator(".spot-name")).toHaveText(["Chapter 1"]);
  });

  test("F5 presents: the bars go away, arrows step through spots, Esc comes back to where she was", async ({ page }) => {
    const spots = [
      { id: "s1", name: "Opening", x: 0, y: 0, zoom: 1 },
      { id: "s2", name: "Twist", x: 3000, y: 2000, zoom: 2 },
    ];
    await open(page, [note("c1", "Opening", -100, -60), note("c2", "Twist", 2900, 1940, "peach")], { spots });
    const before = await view(page);
    await page.keyboard.press("F5");
    await expect(page.locator("html")).toHaveAttribute("data-presenting", "true");
    await expect(page.locator("html")).toHaveAttribute("data-fullscreen", "true");
    await expect(page.locator("#toolbar")).toBeHidden();
    const bar = page.locator("#present-bar");
    await expect(bar).toBeVisible();
    await expect(bar.locator(".present-label")).toHaveText("1 / 2 · Opening");
    await page.keyboard.press("ArrowRight");
    await expect(bar.locator(".present-label")).toHaveText("2 / 2 · Twist");
    await expect.poll(() => page.evaluate(() => (window as any).whitey.editor.gliding)).toBe(false);
    expect((await view(page)).zoom).toBeCloseTo(2, 4);
    await expect(bar.getByRole("button", { name: "Next spot" })).toBeDisabled();
    await bar.getByRole("button", { name: "Previous spot" }).click();
    await expect(bar.locator(".present-label")).toHaveText("1 / 2 · Opening");
    await page.keyboard.press("Escape");
    await expect(page.locator("html")).not.toHaveAttribute("data-presenting", "true");
    await expect(page.locator("html")).toHaveAttribute("data-fullscreen", "false");
    await expect(page.locator("#toolbar")).toBeVisible();
    await expect.poll(async () => (await view(page)).x).toBeCloseTo(before.x, 1);
  });

  test("Present without spots shows the whole board and a stop button", async ({ page }) => {
    await open(page, [note("a", "Only note", 900, 900)]);
    await page.locator('.btn[aria-label="Menu"]').click();
    await page.locator(".main-menu").getByText("View & layers", { exact: true }).click();
    await page.locator(".popover .menu-item", { hasText: "Present" }).click();
    const bar = page.locator("#present-bar");
    await expect(bar.locator(".present-label")).toHaveText("Presenting · Esc to stop");
    await expect(bar.getByRole("button", { name: "Next spot" })).toBeHidden();
    // While presenting, dragging only moves the board: the pen leaves no mark.
    await page.waitForTimeout(150);
    const before = await view(page);
    await scribble(page, [
      [400, 400],
      [600, 460],
    ]);
    expect(await items(page)).toHaveLength(1);
    expect((await view(page)).x).not.toBe(before.x);
    await bar.getByRole("button", { name: /Stop presenting/ }).click();
    await expect(page.locator("#toolbar")).toBeVisible();
    // and drawing works again afterwards
    await scribble(page, [
      [400, 400],
      [600, 460],
    ]);
    expect(await items(page)).toHaveLength(2);
  });
});

test.describe("board background", () => {
  test("pattern and paper color are saved with the board, and the export uses the paper color", async ({ page }) => {
    await open(page, [note("a", "Plot", -100, -60)]);
    await page.locator('.btn[aria-label="Menu"]').click();
    await page.locator(".main-menu").getByText("Workspace", { exact: true }).click();
    await page.locator(".popover .menu-item", { hasText: "Board background" }).click();
    const menu = page.locator(".bg-menu");
    await menu.locator('[data-pattern="plain"]').click();
    await menu.locator('[data-paper="blush"]').click();
    await expect(menu.locator('[data-pattern="plain"]')).toHaveAttribute("aria-pressed", "true");
    expect(await page.evaluate(() => (window as any).whitey.editor.look)).toEqual({ pattern: "plain", paper: "blush" });
    // The board is painted in the new paper color.
    await expect
      .poll(() =>
        page.evaluate(() => {
          const c = document.getElementById("board") as HTMLCanvasElement;
          const d = c.getContext("2d")!.getImageData(Math.round(c.width * 0.8), Math.round(c.height * 0.85), 1, 1).data;
          return [d[0], d[1], d[2]];
        }),
      )
      .toEqual([0xfb, 0xef, 0xee]);
    await menu.locator('[data-pattern="lines"]').click();
    await expect(page.locator(".save-state")).toHaveText("Saved", { timeout: 8000 });
    expect((await savedDoc(page)).look).toEqual({ pattern: "lines", paper: "blush" });
    await page.reload();
    expect(await page.evaluate(() => (window as any).whitey.editor.look)).toEqual({ pattern: "lines", paper: "blush" });

    // Export with the Paper background: the preview (drawn like the file) is blush too.
    await page.keyboard.press("Control+Shift+E");
    const dlg = page.locator("dialog");
    await dlg.getByRole("radio", { name: "PNG" }).click();
    await dlg.getByRole("radio", { name: "Paper" }).click();
    await expect
      .poll(() =>
        page.evaluate(() => {
          const c = document.querySelector("dialog .board-preview") as HTMLCanvasElement | null;
          if (!c) return null;
          const d = c.getContext("2d")!.getImageData(1, 1, 1, 1).data;
          return [d[0], d[1], d[2]];
        }),
      )
      .toEqual([0xfb, 0xef, 0xee]);
  });
});
