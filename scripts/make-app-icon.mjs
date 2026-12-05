// Renders scripts/app-icon.svg to src-tauri/icons/app-icon.png (1024x1024) with
// headless Chrome, then `npm run icons` runs `tauri icon` to produce every size.
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
const svg = readFileSync(new URL("./app-icon.svg", import.meta.url), "utf8");
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? "chrome" });
const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } });
await page.setContent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`);
await page.locator("svg").screenshot({ path: "src-tauri/icons/app-icon.png", omitBackground: true });
await browser.close();
console.log("wrote src-tauri/icons/app-icon.png");
