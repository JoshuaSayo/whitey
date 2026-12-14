// Render the original pen strokes in Chrome. Keep Tauri's unused mobile assets
// in the ignored build directory and copy only the desktop files we ship.
import { chromium } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { copyFileSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const svg = readFileSync(new URL("./app-icon.svg", import.meta.url), "utf8");
writeFileSync("website/img/icon.svg", svg);
const res = "src-tauri/gen/android/app/src/main/res";
const master = "src-tauri/icons/app-icon.png";
const stage = "src-tauri/target/launcher";
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? "chrome" });
try {
  const page = await browser.newPage();
  await page.setContent(`<style>body {margin:0;background:transparent} svg {display:block}</style>${svg}`);
  const mark = page.locator("svg");
  const raster = async (size, path, kind) => {
    await mark.evaluate((el, { size, kind }) => {
      el.setAttribute("width", size);
      el.setAttribute("height", size);
      // Adaptive icons have their own purple background. Fit the drawing
      // inside the central safe circle, including whiskers and pencil tip.
      const adaptive = kind === "foreground";
      el.setAttribute("viewBox", adaptive ? "-76 -76 332 332" : "0 0 180 180");
      const bg = el.querySelector("rect");
      bg.style.display = adaptive ? "none" : "";
      bg.setAttribute("rx", kind === "round" ? "87" : "43");
      el.querySelector("#mascot").setAttribute("transform", kind === "round" ? "translate(9 9) scale(.9)" : "");
    }, { size, kind });
    const bytes = await mark.screenshot({ path, omitBackground: true });
    if (kind === "foreground") {
      const inside = await page.evaluate(async src => {
        const img = new Image();
        img.src = src;
        await img.decode();
        const canvas = document.createElement("canvas");
        const n = canvas.width = canvas.height = img.width;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0);
        const rgba = ctx.getImageData(0, 0, n, n).data;
        const radius = n * 33 / 108;
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
          if (rgba[(y * n + x) * 4 + 3] > 32 &&
              Math.hypot(x + .5 - n / 2, y + .5 - n / 2) > radius) return false;
        }
        return true;
      }, "data:image/png;base64," + bytes.toString("base64"));
      if (!inside) throw Error(path + " extends beyond the adaptive icon safe zone");
    }
  };
  await raster(1024, master, "desktop");
  for (const [dpi, scale] of Object.entries({ mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 })) {
    const prefix = `${res}/mipmap-${dpi}/ic_launcher`;
    await raster(48 * scale, prefix + ".png", "desktop");
    await raster(48 * scale, prefix + "_round.png", "round");
    await raster(108 * scale, prefix + "_foreground.png", "foreground");
  }
} finally {
  await browser.close();
}
const cli = createRequire(import.meta.url).resolve("@tauri-apps/cli/tauri.js");
execFileSync(process.execPath, [cli, "icon", master, "--output", stage], { stdio: "inherit" });
for (const name of readdirSync(stage)) {
  if (/\.(png|ico|icns)$/.test(name)) copyFileSync(`${stage}/${name}`, `src-tauri/icons/${name}`);
}
