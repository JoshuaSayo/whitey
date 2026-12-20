import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

const items = (p: Page) => p.evaluate(() => (window as any).whitey.editor.items as any[]);
const btn = (p: Page, name: string) => p.getByRole("button", { name, exact: true });
async function start(p: Page, data: object[] = [], version = 11, phone = false) {
  await p.addInitScript(
    ({ data, version, phone }) => {
      if (sessionStorage.getItem("seed31")) return;
      sessionStorage.setItem("seed31", "1");
      localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
      if (phone) localStorage.setItem("whitey.e2e.mobile", "1");
      localStorage.setItem(
        "whitey.workspace",
        JSON.stringify({ format: "whitey", version, items: data, view: { x: -640, y: -400, zoom: 1 }, meta: {} }),
      );
    },
    { data, version, phone },
  );
  await p.goto("/");
  await expect(p.locator(".save-state")).toHaveText(/Saved|New board/);
}
async function select(p: Page, ids: string[]) {
  await p.evaluate((ids) => {
    const e = (window as any).whitey.editor;
    e.setTool("lasso");
    e.select(ids);
  }, ids);
}
async function draw(p: Page, x: number, y: number, xx: number, yy: number) {
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(xx, yy, { steps: 16 });
  await p.mouse.up();
}
async function save(p: Page, selector: string) {
  const wait = p.waitForEvent("download");
  await p.locator(selector).click();
  const file = await wait;
  return readFile(await file.path());
}

async function pose(p: Page) {
  await btn(p, "Menu").click();
  await p.locator(".menu-item").filter({ hasText: "Draw with Whitey" }).click();
  await expect(p.locator(".pose-stage")).toBeVisible();
}
async function svg(p: Page) {
  await btn(p, "Menu").click();
  await p.locator(".menu-item").filter({ hasText: "Export" }).click();
  await p.locator('[data-value="svg"]').click();
  return (await save(p, '[data-action="export"]')).toString("utf8");
}
test("drag a finger, orbit, save a pose, edit and reuse an independent copy", async ({ page: p }) => {
  await start(p);
  await btn(p, "Draw with Whitey").click();
  const pin = p.locator('.pins i[title="Index tip"]');
  await expect(pin).toBeVisible();
  const at = (await pin.boundingBox())!;
  await draw(p, at.x + at.width / 2, at.y + at.height / 2, at.x + 40, at.y + 40);
  await expect(p.getByLabel("Body part")).toHaveValue("index");
  await p.locator(".mirror").click();
  await btn(p, "Camera").click();
  await p.locator(".pose-stage").press("ArrowRight");
  await p.locator('[data-key="perspective"]').press("End");
  await p.locator(".keep-pose summary").click();
  await p.getByLabel("Pose name").fill("My first palm");
  await btn(p, "Save pose").click();
  await expect(p.locator(".keep-pose small")).toContainText("Saved");
  await btn(p, "Place reference").click();
  const [a] = await items(p);
  expect(a.pose).toMatchObject({ kind: "hand", anatomical: true, left: true, yaw: -8, perspective: 100 });
  expect(a.pose.joints.indexSpread).not.toBe(11);
  await btn(p, "Edit pose").click();
  await btn(p, "Peace").click();
  await btn(p, "Apply changes").click();
  expect((await items(p))[0].pose.joints).not.toEqual(a.pose.joints);
  await p.evaluate(async () => (window as any).whitey.newBlankBoard());
  await btn(p, "Draw with Whitey").click();
  await p.locator(".pose-editor .my-poses").click();
  await btn(p, "Place My first palm").click();
  const [b] = await items(p);
  expect(b.pose).toEqual(a.pose);
  expect(b.id).not.toEqual(a.id);
});
test("a traced format 12 guide keeps its shape until the artist opts in", async ({ page: p }) => {
  const legacy = {
    id: "old-palm",
    type: "pose",
    x: 0,
    y: 0,
    w: 320,
    h: 320,
    locked: true,
    pose: { kind: "hand", finish: "ink", yaw: 21, joints: { indexBend: 18 } },
  };
  await start(p, [legacy], 12);
  const [original] = await items(p);
  await pose(p);
  await p.getByLabel("On this board").selectOption(legacy.id);
  const toggle = p.getByLabel("Use anatomical model");
  await expect(toggle).not.toBeChecked();
  // The controls update immediately, but the canvas still holds the previous
  // guide until the next animation frame. Compare the actual rendered guides.
  const preview = () => p.locator(".pose-stage canvas").evaluate(async (c) => {
    await document.fonts.ready;
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    const canvas = c as HTMLCanvasElement;
    const pixels = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
    if (!pixels.some((value, i) => value !== pixels[i % 4])) throw Error("Blank pose preview");
    const digest = await crypto.subtle.digest("SHA-256", pixels);
    return { size: canvas.width, digest: Array.from(new Uint8Array(digest)) };
  });
  const before = await preview();
  expect(before.size).toBeGreaterThanOrEqual(420);
  await toggle.check();
  const detailed = await preview();
  expect(detailed.size).toBe(before.size);
  expect(detailed.digest).not.toEqual(before.digest);
  await toggle.uncheck();
  expect(await preview()).toEqual(before);
  await toggle.check();
  await btn(p, "Apply changes").click();
  await expect(p.locator(".save-state")).toHaveText("Saved");
  await p.reload();
  await expect(p.locator(".save-state")).toHaveText("Saved");
  expect((await items(p))[0]).toEqual({ ...original, pose: { ...original.pose, anatomical: true } });
});
test("lock, trace, reload and choose when to include a guide in SVG", async ({ page: p }) => {
  await start(p);
  await pose(p);
  await btn(p, "Full body").click();
  await btn(p, "Wave").click();
  await p.getByLabel("Body part").selectOption("size");
  await p.locator('[data-key="sizeHead"]').press("End");
  await btn(p, "Trace").click();
  await p.getByLabel("Reference style").selectOption("ink");
  await p.locator('[data-key="opacity"]').press("Home");
  await p.getByLabel("Lock for tracing").check();
  await btn(p, "Place reference").click();
  await draw(p, 410, 335, 600, 390);
  const [a, b] = await items(p);
  expect(a).toMatchObject({
    type: "pose",
    locked: true,
    pose: { kind: "body", finish: "ink", opacity: 5, joints: { sizeHead: 148 } },
  });
  expect(b.type).toBe("stroke");
  await expect(p.locator(".save-state")).toHaveText(/Saved/);
  await p.reload();
  await expect(p.locator(".save-state")).toHaveText(/Saved/);
  expect((await items(p))[0].pose).toEqual(a.pose);
  expect(await svg(p)).not.toContain("data:image/png");
  await p.keyboard.press("Escape");
  await pose(p);
  await p.getByLabel("On this board").selectOption(a.id);
  await p.getByLabel("Include in exports").check();
  await btn(p, "Apply changes").click();
  await select(p, [a.id]);
  expect(await svg(p)).toContain("data:image/png;base64");
});
for (const [width, height] of [
  [1280, 800],
  [320, 610],
  [640, 360],
  [390, 844],
  [820, 1024],
]) {
  test("beginner sketch keeps only the learner's marks in the final view " + width, async ({ page: p }) => {
    await p.setViewportSize({ width, height });
    await start(p, [], 11, width < 1000);
    await btn(p, "Draw with Whitey").click();
    if (width !== 390) await btn(p, "Full body").click();
    await expect(btn(p, "Guided sketch")).toBeVisible();
    expect(await p.locator(".pose-editor").evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThan(3);
    await btn(p, "Guided sketch").click();
    await expect(p.locator(".sketch-guide")).toContainText("Step 1 of 4");
    await expect(p.locator(".first-line path")).toHaveCount(1);
    await btn(p, "Show me").click();
    await expect(p.locator(".first-line path")).toHaveCount(1);
    const [guide] = await items(p);
    expect(guide).toMatchObject({ type: "pose", locked: true, pose: { finish: "gesture", include: false } });
    await draw(p, width * 0.41, height * 0.39, width * 0.51, height * 0.43);
    await expect(p.locator(".first-line")).toHaveCount(0);
    const ink = (await items(p))[1];
    expect(ink.type).toBe("stroke");
    await btn(p, "Next").click();
    expect((await items(p))[0].pose.finish).toBe("forms");
    await btn(p, "Next").click();
    expect((await items(p))[0].pose.finish).toBe("ink");
    await btn(p, "Hide guide").click();
    expect((await items(p))[0].hidden).toBe(true);
    await btn(p, "Back").click();
    expect((await items(p))[0].hidden).toBeFalsy();
    await btn(p, "Hide guide").click();
    await btn(p, "Finish").click();
    await expect(p.locator(".sketch-guide")).toHaveCount(0);
    expect((await items(p))[1]).toEqual(ink);
    await pose(p);
    await p.getByLabel("On this board").selectOption(guide.id);
    await p.getByLabel("Hide on board").uncheck();
    await btn(p, "Apply changes").click();
    expect((await items(p))[0].hidden).toBeFalsy();
  });
}

test("slide, rotate, shape and light a reference without losing its proportions on pose change", async ({ page: p }) => {
  await start(p);
  await btn(p, "Draw with Whitey").click();
  const tip = p.locator('.pins i[title="Index tip"]');
  const originalTip = await tip.elementHandle();
  await p.locator('[data-key="grip"]').press("Home");
  await btn(p, "Slide").click();
  const pin = p.locator('.pins i[title="Index tip"]');
  await expect(pin).toBeVisible();
  await expect(p.locator(".pins .picked")).toBeVisible();
  expect(await originalTip.evaluate((el) => el.isConnected)).toBe(true);
  const b = (await pin.boundingBox())!;
  await draw(p, b.x + b.width / 2, b.y + b.height / 2, b.x + 60, b.y);
  expect(Number(await p.locator('[data-key="indexBend"]').inputValue())).toBeGreaterThan(5);
  await btn(p, "Ring").click();
  await p.getByLabel("Ring angle").selectOption("indexTip");
  const ring = p.locator(".joint-ring");
  await expect(ring).toBeVisible();
  await expect(ring).toHaveCSS("transform", /^matrix\(1, 0, 0, 1,/);
  const r = (await ring.boundingBox())!;
  await draw(p, r.x + r.width, r.y + r.height / 2, r.x + r.width / 2, r.y + r.height);
  expect(Number(await p.locator('[data-key="indexTip"]').inputValue())).toBeGreaterThan(20);
  const before = await p.locator(".pose-stage canvas").evaluate((c: HTMLCanvasElement) => c.toDataURL());
  await btn(p, "Shape").click();
  await btn(p, "Fine").click();
  await p.locator('[data-key="mixAngular"]').press("End");
  const feature = p.getByLabel("Hand features");
  await feature.selectOption("Index");
  await p.locator('[data-key="IndexLength"]').press("End");
  await feature.selectOption("Nails");
  await p.locator('[data-key="squareness"]').press("End");
  await feature.selectOption("Wrist");
  await p.getByLabel("Hide wrist").check();
  await btn(p, "Point").click();
  await btn(p, "Light").click();
  const ball = (await p.locator(".light-ball").boundingBox())!;
  await draw(p, ball.x + 55, ball.y + 55, ball.x + 96, ball.y + 65);
  await p.locator('[data-key="strength"]').press("End");
  await btn(p, "Trace").click();
  await p.getByLabel("Show construction lines").check();
  expect(await p.locator(".pose-stage canvas").evaluate((c: HTMLCanvasElement) => c.toDataURL())).not.toBe(before);
  await btn(p, "Place reference").click();
  const [{ pose }] = await items(p);
  expect(pose.detail).toMatchObject({
    mixFine: 100,
    mixAngular: 100,
    IndexLength: 130,
    squareness: 100,
    hideWrist: 1,
    strength: 165,
    showBones: 1,
  });
  expect(pose.detail.lightX).toBeGreaterThan(50);
});
test("link hands to the figure on a narrow screen, switch gesture and reopen the figure", async ({ page: p }) => {
  await p.setViewportSize({ width: 360, height: 740 });
  await start(p, [], 11, true);
  await btn(p, "Draw with Whitey").click();
  await btn(p, "Full body").click();
  await btn(p, "Hands").click();
  await btn(p, "Both").click();
  await btn(p, "Pose fingers up close").click();
  await btn(p, "Peace").click();
  await btn(p, "Shape").click();
  await btn(p, "Long").click();
  await btn(p, "Apply to figure").click();
  await btn(p, "Wave").click();
  await btn(p, "Place reference").click();
  const [a] = await items(p);
  expect(a.pose.hands.right.detail.mixLong).toBe(100);
  expect(a.pose.hands.left.joints).toEqual(a.pose.hands.right.joints);
  expect(a.pose.joints.rightArmLift).toBe(102);
  await expect(p.locator(".save-state")).toHaveText(/Saved/);
  await p.reload();
  await expect(p.locator(".save-state")).toHaveText(/Saved/);
  await pose(p);
  await p.getByLabel("On this board").selectOption(a.id);
  await btn(p, "Hands").click();
  await btn(p, "Left hand").click();
  await btn(p, "Restore figure hands").click();
  await btn(p, "Apply changes").click();
  const [updated] = await items(p);
  expect(updated.pose.hands.left).toBeUndefined();
  expect(updated.pose.hands.right).toEqual(a.pose.hands.right);
});
