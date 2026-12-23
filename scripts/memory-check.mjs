// Compares how much memory two builds use on the same large board, and fails when
// the new one uses clearly more. Run it after `vite build` of both versions:
//   node scripts/memory-check.mjs <last release's dist> <this dist>
// Set PW_CHANNEL=chrome to use the installed Chrome.
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { chromium } from "@playwright/test";

const [base, next] = process.argv.slice(2);
if (!base || !next) throw Error("Usage: node scripts/memory-check.mjs <last release's dist> <this dist>");
const ROUNDS = 3;
// Room for the ordinary difference between two runs of the same build.
const LIMITS = { page: { mb: 15, share: 0.12 }, heap: { mb: 3, share: 0.15 } };
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".wasm": "application/wasm" };

function serve(dir) {
  const root = path.resolve(dir);
  const server = http.createServer(async (req, res) => {
    const file = path.join(root, path.normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/[\\/]$/, "/index.html"));
    try {
      if (!file.startsWith(root + path.sep)) throw Error("outside");
      const body = await readFile(file);
      res.setHeader("content-type", TYPES[path.extname(file)] ?? "application/octet-stream");
      res.end(body);
    } catch {
      res.statusCode = 404;
      res.end();
    }
  });
  return new Promise((done) => server.listen(0, "127.0.0.1", () => done(server)));
}

/** Memory only this process uses, in MB. */
async function privateMemory(pid) {
  if (process.platform === "linux") {
    const text = await readFile(`/proc/${pid}/smaps_rollup`, "utf8");
    return [...text.matchAll(/^Private_\w+:\s+(\d+) kB$/gm)].reduce((n, m) => n + Number(m[1]), 0) / 1024;
  }
  if (process.platform === "win32") {
    return Number(execFileSync("powershell", ["-NoProfile", "-Command", `(Get-Process -Id ${pid}).PrivateMemorySize64`])) / 1024 / 1024;
  }
  throw Error("This check runs on Linux and Windows.");
}

/** 1,000 notes, 60 pen strokes and five 4096 × 2048 photos, made in the page so no large file is kept in the repository. */
async function openLargeBoard() {
  const items = [], assets = {};
  for (let k = 0; k < 5; k++) {
    const c = new OffscreenCanvas(4096, 2048), g = c.getContext("2d");
    const wash = g.createLinearGradient(0, 0, 4096, 2048);
    wash.addColorStop(0, `hsl(${k * 70} 70% 70%)`);
    wash.addColorStop(1, `hsl(${k * 70 + 90} 60% 35%)`);
    g.fillStyle = wash;
    g.fillRect(0, 0, 4096, 2048);
    for (let i = 0; i < 1500; i++) {
      g.fillStyle = `hsl(${(i * 47) % 360} 70% 60% / .5)`;
      g.fillRect((i * 733) % 4096, (i * 389) % 2048, 90, 40);
    }
    const bytes = new Uint8Array(await (await c.convertToBlob({ type: "image/jpeg", quality: 0.8 })).arrayBuffer());
    const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");
    let text = "";
    for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
    assets[hash + ".jpg"] = btoa(text);
    items.push({ id: "photo" + k, type: "image", x: -280, y: 86 + k * 520, w: 960, h: 480, src: hash + ".jpg" });
  }
  for (let i = 0; i < 1000; i++) {
    items.push({ type: "note", id: "n" + i, text: "Sample " + i, x: 760 + (i % 25) * 122, y: 86 + Math.floor(i / 25) * 90, w: 104, h: 72, fontSize: 16, color: i % 2 ? "#e6ceff" : "#ffeaa8" });
  }
  for (let i = 0; i < 60; i++) {
    const points = [];
    for (let j = 0; j < 200; j++) points.push(-280 + j * 4, 2750 + i * 14 + Math.sin(j / 9) * 10, 0.5);
    items.push({ id: "ink" + i, type: "stroke", color: "#26262e", width: 4, pressure: true, points });
  }
  const now = "2026-01-01T00:00:00.000Z";
  // Both builds open this board, so keep a format that the last release can read.
  const json = JSON.stringify({ format: "whitey", version: 18, view: { x: 0, y: 0, zoom: 1 }, meta: { created: now, modified: now, app: "0.2.4" }, items, assets });
  window.whitey.platform.openBoardFile = async () => ({ name: "Memory.whitey", path: "memory", json });
  await window.whitey.openBoard();
  return window.whitey.editor.items.length;
}

async function measure(dir) {
  const server = await serve(dir);
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
  try {
    const context = await browser.newContext({ viewport: { width: 360, height: 716 }, deviceScaleFactor: 2, hasTouch: true });
    await context.addInitScript(() => {
      localStorage.setItem("whitey.e2e.mobile", "1");
      localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
    });
    const page = await context.newPage();
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.waitForSelector(".save-state");
    const count = await page.evaluate(openLargeBoard);
    if (count !== 1065) throw Error(`The test board opened with ${count} of 1065 items.`);
    const system = await browser.newBrowserCDPSession();
    const cdp = await context.newCDPSession(page);
    const read = async () => {
      await cdp.send("HeapProfiler.collectGarbage");
      const { usedSize } = await cdp.send("Runtime.getHeapUsage");
      const { processInfo } = await system.send("SystemInfo.getProcessInfo");
      const pages = await Promise.all(processInfo.filter((p) => p.type === "renderer").map((p) => privateMemory(p.id)));
      return { page: Math.max(...pages), heap: usedSize / 1024 / 1024 };
    };
    const result = {};
    await page.waitForTimeout(2500);
    result["board open"] = await read();
    await page.evaluate(() => {
      const e = window.whitey.editor;
      e.setView({ ...e.view, zoom: 0.08 });
    });
    await page.waitForTimeout(4000);
    result["zoomed out"] = await read();
    await page.evaluate(() => window.whitey.layers.show());
    await page.waitForTimeout(1200);
    result["Layers open"] = await read();
    return result;
  } finally {
    await browser.close();
    server.close();
  }
}

const runs = { base: [], next: [] };
for (let i = 0; i < ROUNDS; i++) {
  // Swap the order each time, so neither build always goes first.
  for (const k of i % 2 ? ["next", "base"] : ["base", "next"]) runs[k].push(await measure(k === "base" ? base : next));
}
const median = (list) => list.sort((a, b) => a - b)[list.length >> 1];
let failed = false;
for (const moment of Object.keys(runs.base[0])) {
  for (const [kind, limit] of Object.entries(LIMITS)) {
    const before = median(runs.base.map((r) => r[moment][kind]));
    const after = median(runs.next.map((r) => r[moment][kind]));
    const over = after > before + Math.max(limit.mb, before * limit.share);
    failed ||= over;
    console.log(`${over ? "TOO HIGH" : "ok"}  ${moment}, ${kind === "page" ? "page memory" : "JavaScript heap"}: ${before.toFixed(1)} MB in the last release, ${after.toFixed(1)} MB now`);
  }
}
if (failed) {
  console.error("Whitey uses clearly more memory than the last release on a large board.");
  process.exit(1);
}
