import { expect, test, type Page } from "@playwright/test";

// A small, valid PDF with alternate orientations, live text and distinct coloured pages.
function sample(count = 6) {
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", "", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  const kids = [];
  for (let n = 1; n <= count; n++) {
    const content = "0.8 0.4 " + n / 10 + " rg 20 20 160 90 re f BT /F1 24 Tf 25 148 Td (Station " + n + ") Tj ET";
    kids.push(objects.length + 1 + " 0 R");
    objects.push(
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " +
        (n % 2 ? "200 300" : "300 200") +
        "] /Resources << /Font << /F1 3 0 R >> >> /Contents " +
        (objects.length + 2) +
        " 0 R >>",
      "<< /Length " + content.length + " >>\nstream\n" + content + "\nendstream",
    );
  }
  objects[1] = "<< /Type /Pages /Kids [" + kids.join(" ") + "] /Count " + count + " >>";
  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((o, i) => {
    const offset = pdf.length;
    pdf += i + 1 + " 0 obj\n" + o + "\nendobj\n";
    return offset.toString().padStart(10, "0") + " 00000 n \n";
  });
  const pos = pdf.length;
  return Buffer.from(
    pdf +
      "xref\n0 " +
      (objects.length + 1) +
      "\n0000000000 65535 f \n" +
      offsets.join("") +
      "trailer\n<< /Size " +
      (objects.length + 1) +
      " /Root 1 0 R >>\nstartxref\n" +
      pos +
      "\n%%EOF\n",
  );
}

async function start(page: Page, phone = false) {
  await page.addInitScript((phone) => {
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
    if (phone) localStorage.setItem("whitey.e2e.mobile", "1");
  }, phone);
  await page.goto("/");
  await page.waitForFunction(() => !!(window as any).whitey?.editor);
}
const items = (p: Page) => p.evaluate(() => (window as any).whitey.editor.items);
async function pick(p: Page, buffer = sample()) {
  const chooser = p.waitForEvent("filechooser");
  if (await p.locator(".add-btn").isVisible()) {
    await p.locator(".add-btn").click();
    await p.locator(".sheet-tile", { hasText: "PDF pages" }).click();
  } else {
    await p.locator('button[aria-label="Menu"]').click();
    await p.locator(".main-menu").getByText("Boards & backups", { exact: true }).click();
    await p.locator(".main-menu").getByText("Add PDF pages", { exact: true }).click();
  }
  await (await chooser).setFiles({ name: "Private filename.pdf", mimeType: "application/pdf", buffer });
}

test("pick only the wanted pages offline, restore assets and undo the whole batch", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  await start(page);
  const requests: string[] = [];
  page.on("request", (r) => {
    if (!r.url().startsWith(new URL(page.url()).origin) && /^https?:/.test(r.url())) requests.push(r.url());
  });
  const before = await items(page);
  await pick(page);
  const d = page.locator(".pdf-import");
  await expect(d.getByText("1–4 of 6")).toBeVisible();
  await expect
    .poll(() =>
      d
        .locator("canvas")
        .last()
        .evaluate((c: HTMLCanvasElement) => c.getContext("2d")!.getImageData(40, c.height - 40, 1, 1).data[0]),
    )
    .toBe(204);
  await d.locator("input").fill("0, 1–7");
  await expect(d.locator(".primary")).toBeDisabled();
  await d.locator("input").fill("2, 2");
  await d.getByLabel("Next previews").click();
  await d.locator('[data-page="5"]').click();
  await d.locator("select").selectOption("row");
  await d.getByText("Add 2 pages").click();
  await expect(d).toBeHidden();
  const after = await items(page);
  expect(after).toHaveLength(before.length + 4);
  expect(JSON.stringify(after)).not.toContain("Private filename");
  const frames = after.filter((i: any) => i.frame).sort((a: any, b: any) => a.frameOrder - b.frameOrder);
  expect(frames.map((f: any) => f.frame)).toEqual(["Page 2", "Page 5"]);
  const pictures = after.filter((i: any) => i.type === "image");
  expect(pictures[0].w).toBeGreaterThan(pictures[0].h);
  expect(pictures[1].x).toBeGreaterThan(pictures[0].x + pictures[0].w);
  expect(pictures[0].src).not.toBe(pictures[1].src);
  await page.keyboard.press("Control+z");
  expect(await items(page)).toEqual(before);
  await page.keyboard.press("Control+y");
  expect(await items(page)).toEqual(after);
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("whitey.workspace") ?? "{}").items?.length === 4);
  await page.reload();
  await page.waitForFunction(() => (window as any).whitey?.editor.items.length === 4);
  expect(await items(page)).toEqual(after);
  expect(requests).toEqual([]);
  expect(errors).toEqual([]);
});
test("cancel or reject a damaged PDF without changing the board", async ({ page }) => {
  await start(page);
  const before = await items(page);
  await pick(page, Buffer.from("not a PDF"));
  await expect(page.locator(".pdf-import .problem")).toContainText("PDF");
  await page.locator(".pdf-import .secondary").click();
  await pick(page);
  await expect(page.locator(".pdf-previews button")).toHaveCount(4);
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog")).toBeHidden();
  expect(await items(page)).toEqual(before);
});
test("show a distant range from a dropped PDF and cancel an in-flight render", async ({ page }) => {
  await start(page);
  const before = await items(page);
  const data = sample(27).toString();
  await page.evaluate((data) => {
    const dt = new DataTransfer();
    dt.items.add(new File([data], "Train.PDF"));
    document
      .querySelector("#stage")!
      .dispatchEvent(
        new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true, clientX: 300, clientY: 240 }),
      );
  }, data);
  const dialog = page.locator(".pdf-import");
  await dialog.locator("input").fill("21–24");
  await dialog.getByText("Show", { exact: true }).click();
  await expect(dialog.locator('[data-page="21"]')).toHaveAttribute("aria-pressed", "true");
  await dialog.evaluate((el) => {
    (el.querySelector(".primary") as HTMLButtonElement).click();
    (el.querySelector(".secondary") as HTMLButtonElement).click();
  });
  await pick(page, sample(1));
  await expect(dialog.getByText("Add 1 page")).toBeEnabled();
  expect(await items(page)).toEqual(before);
});
test("a board change before placement cannot be overwritten by PDF import", async ({ page }) => {
  await start(page);
  await pick(page, sample(2));
  await expect(page.locator(".pdf-import .primary")).toBeEnabled();
  await page.evaluate(() => {
    const ed = (window as any).whitey.editor;
    ed.commit(
      [
        ...ed.items,
        {
          id: "retained",
          type: "note",
          text: "Keep",
          x: 100,
          y: 200,
          w: 160,
          h: 120,
          color: "#ffccaa",
          fontSize: 20,
        },
      ],
      "Keep",
    );
  });
  await page.locator(".pdf-import .primary").click();
  await expect(page.getByText("The board changed. Choose the PDF again.")).toBeVisible();
  expect((await items(page)).map((i: any) => i.id)).toEqual(["retained"]);
});
test("the first-run tour does not close an import opened during startup", async ({ page }) => {
  await page.addInitScript((pdf) => {
    const timer = setInterval(() => {
      const app = (window as any).whitey;
      if (!app?.editor || !document.querySelector(".tab-new")) return;
      clearInterval(timer);
      app.openPdf(new File([pdf], "First.pdf", { type: "application/pdf" }), null);
    }, 10);
  }, sample(2).toString());
  await page.goto("/");
  const add = page.locator(".pdf-import .primary");
  await expect(add).toBeEnabled();
  // Wait past the 500 ms first-run tour timer, even when the worker loaded immediately.
  await page.waitForTimeout(700);
  await expect(add).toBeVisible();
  await add.click();
  await expect.poll(async () => (await items(page)).filter((i: any) => i.frame === "Page 1").length).toBe(1);
});
test("PDF import finishes with readable pages even when the main thread's JPEG callback stalls", async ({ page }) => {
  await start(page);
  await page.evaluate(() => {
    const encode = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (done, type, quality) {
      if (type !== "image/jpeg") encode.call(this, done, type, quality);
    };
  });
  await pick(page, sample(1));
  const dialog = page.locator(".pdf-import");
  await dialog.getByText("Add 1 page").click();
  await expect(dialog).toBeHidden();
  const result = await page.evaluate(async () => {
    const app = (window as any).whitey;
    const { src } = app.editor.items.find((i: any) => i.type === "image");
    const bytes = await app.platform.readAsset(src);
    const bitmap = await createImageBitmap(new Blob([bytes]));
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(bitmap, 400, 1800, 1, 1, 0, 0, 1, 1);
    const red = ctx.getImageData(0, 0, 1, 1).data[0];
    const size = [bitmap.width, bitmap.height];
    bitmap.close();
    return { magic: [...bytes.slice(0, 2)], size, red };
  });
  expect(result.magic).toEqual([0xff, 0xd8]);
  expect(result.size).toEqual([1536, 2304]);
  expect(Math.abs(result.red - 204)).toBeLessThan(4);
});

test.describe("PDF on a phone", () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 640 } });
  test("a short screen can choose and add a page", async ({ page }) => {
    await start(page, true);
    await pick(page, sample(1));
    const d = page.locator(".pdf-import");
    await expect(d.getByText("Add 1 page")).toBeEnabled();
    expect(await d.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    for (const [width, height] of [
      [320, 640],
      [640, 320],
    ]) {
      await page.setViewportSize({ width, height });
      await expect
        .poll(() =>
          d.evaluate((el) => {
            const box = (s: string) => el.querySelector(s)!.getBoundingClientRect();
            return (
              box(".pdf-choices").bottom <= box('[role="status"]').top &&
              box('[role="status"]').bottom <= box(".actions").top &&
              box(".actions").bottom <= innerHeight &&
              el.scrollWidth <= el.clientWidth
            );
          }),
        )
        .toBe(true);
      await d.locator("select").selectOption("grid");
    }
    await d.getByText("Add 1 page").tap();
    await expect(d).toBeHidden();
    expect(await items(page)).toHaveLength(2);
  });
});

async function addTwo(p: Page, phone = false) {
  await start(p, phone);
  await pick(p, sample(2));
  await p.locator('.pdf-import [data-page="2"]').click();
  await p.locator(".pdf-import .primary").click();
  await expect(p.locator("dialog")).toBeHidden();
  await p.evaluate(() => (window as any).whitey.exportBoard());
  await p.getByText("Frames to PDF", { exact: true }).click();
  await expect(p.locator(".pdf-row")).toHaveCount(2);
}
test("annotate on the board, reorder just the PDF, and reopen the ordered pages", async ({ page }) => {
  await addTwo(page);
  const original = await items(page);
  const root = page.locator(".page-pdf");
  await root.getByText("Select all").click();
  await root.getByLabel("PDF quality").selectOption("1");
  await root.getByLabel("Mark up Page 1", { exact: true }).click();
  await expect(page.locator(".page-review")).toBeVisible();
  await expect(page.getByLabel("Previous page", { exact: true })).toBeDisabled();
  const draw = async () => {
    const at = await page.evaluate(() => {
      const ed = (window as any).whitey.editor;
      const i = ed.items.find((i: any) => i.type === "image" && i.frameId === ed.annotationFrame);
      return [(i.x + i.w / 2 - ed.view.x) * ed.view.zoom, (i.y + i.h / 2 - ed.view.y) * ed.view.zoom];
    });
    await page.mouse.move(at[0] - 40, at[1]);
    await page.mouse.down();
    await page.mouse.move(at[0] + 42, at[1], { steps: 10 });
    await page.mouse.up();
  };
  await draw();
  const img = original.filter((i: any) => i.type === "image");
  expect((await items(page)).at(-1)).toMatchObject({ type: "stroke", highlight: true, frameId: img[0].frameId });
  await page.keyboard.press("p");
  await page.evaluate(() => (window as any).whitey.editor.setColor("#d33c67"));
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document.querySelector("#toolbar")!.getBoundingClientRect().bottom <=
          document.querySelector(".page-review")!.getBoundingClientRect().top,
      ),
    )
    .toBe(true);
  await page.getByLabel("Next page", { exact: true }).click();
  await page.keyboard.press("p");
  await draw();
  expect((await items(page)).at(-1)).toMatchObject({ type: "stroke", frameId: img[1].frameId });
  await page.keyboard.press("Control+z");
  expect(await items(page)).toHaveLength(5);
  await page.keyboard.press("Control+y");
  expect(await items(page)).toHaveLength(6);
  await page.getByLabel("Choose PDF pages", { exact: true }).click();
  await expect(root.getByLabel("Include Page 1")).toBeChecked();
  await expect(root.getByLabel("PDF quality")).toHaveValue("1");
  await root.getByLabel("Move Page 2 earlier").click();
  await expect(root.locator(".pdf-row strong")).toHaveText(["Page 2", "Page 1"]);
  const file = page.waitForEvent("download");
  await root.getByText("Save PDF").click();
  const download = await file;
  const data = await (await import("node:fs/promises")).readFile(await download.path());
  const bytes = data.toString("latin1");
  expect(bytes).toContain("/Count 2");
  expect(bytes.indexOf("/MediaBox [0 0 300 200]")).toBeGreaterThan(0);
  expect(bytes.indexOf("/MediaBox [0 0 200 300]")).toBeGreaterThan(bytes.indexOf("/MediaBox [0 0 300 200]"));
  await page.locator(".review-done").click();
  expect((await items(page)).slice(0, 4)).toEqual(original);
  await pick(page, data);
  await expect
    .poll(() =>
      page
        .locator(".pdf-previews canvas")
        .evaluateAll((els) => els.map((el) => (el as HTMLCanvasElement).width > (el as HTMLCanvasElement).height)),
    )
    .toEqual([true, false]);
  await page.keyboard.press("Escape");
});
test("PDF output waits for a choice, respects cancel, and stops on a missing picture", async ({ page }) => {
  await addTwo(page);
  const root = page.locator(".page-pdf");
  await expect(root.locator("button.primary")).toBeDisabled();
  await root.getByText("Select all").click();
  await page.evaluate(() => {
    (window as any).whitey.platform.saveExportFile = async () => null;
  });
  await root.locator("button.primary").click();
  await expect(root.getByRole("status")).toContainText("cancelled");
  await page.evaluate(() => {
    (window as any).whitey.assets.isMissing = () => true;
  });
  await root.locator("button.primary").click();
  await expect(root.getByRole("status")).toContainText("missing");
  await root.getByText("Cancel").click();
  expect(await items(page)).toHaveLength(4);
});
test.describe("Page review on a phone", () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 640 } });
  test("every control stays reachable after rotation and Done restores the pen", async ({ page }) => {
    await addTwo(page, true);
    await page.locator(".page-pdf").getByLabel("Mark up Page 2", { exact: true }).tap();
    const rail = page.locator(".page-review");
    for (const [width, height] of [
      [320, 640],
      [640, 320],
      [390, 780],
    ]) {
      await page.setViewportSize({ width, height });
      await expect
        .poll(() =>
          rail.evaluate((el) => {
            const b = el.getBoundingClientRect();
            const overlaps = [...document.querySelectorAll(".dock, .appbar, .boards-btn")].some((other) => {
              const r = other.getBoundingClientRect();
              return r.width && b.top < r.bottom && b.bottom > r.top && b.left < r.right && b.right > r.left;
            });
            return (
              !overlaps &&
              b.left >= 0 &&
              b.right <= innerWidth &&
              b.bottom <= innerHeight &&
              el.scrollWidth <= el.clientWidth + 1
            );
          }),
        )
        .toBe(true);
    }
    await rail.getByText("Done").tap();
    expect(await page.evaluate(() => (window as any).whitey.editor.tool)).toBe("pen");
  });
});
