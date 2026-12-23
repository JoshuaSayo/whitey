// Recreate the public Night Class example plus one note from the Windows
// 0.1.48 file-lock test. The hash pins every byte, including five pictures.
import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";

registerHooks({
  resolve(id, context, next) {
    return next(id.startsWith(".") && !/\.[a-z]+$/i.test(id) ? id + ".ts" : id, context);
  },
});
const { parseDocument, serializeDocument } = await import("../../src/model/document.ts");
const { handoffCopy } = await import("../../src/model/handoff.ts");
const { doc, assets, fonts } = parseDocument(readFileSync("website/boards/Whitey-Night-Class.whitey", "utf8"));
const board = handoffCopy(doc, true);
const last = { id: "qa-win-locked", frameId: "plan", type: "note", x: 80, y: 160, w: 185, h: 130,
  text: "The last edit survives", color: "#fff1a6", fontSize: 19 };
const date = new Date("2026-12-20T17:43:12.346Z");
const copy = JSON.parse(serializeDocument({ ...board, items: [...board.items, last] }, date, assets, fonts));
// That version saved format 18, whatever this one saves.
const data = JSON.stringify({ ...copy, version: 18, meta: { ...copy.meta, app: "0.1.48" } });
assert.equal(createHash("sha256").update(data).digest("hex"),
  "408b4988e0cf3f36349f052b29872dbe5516cbe6f4bfef5734d576a9509b7dc8");
writeFileSync(process.argv[2], data);
