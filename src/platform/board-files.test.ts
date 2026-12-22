import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { parseDocument, serializeDocument } from "../model/document";
import { manifest } from "../model/handoff";

const directory = new URL("../../website/boards/", import.meta.url);
const boards = readdirSync(directory).filter(name => name.endsWith(".whitey"));

it.each(boards)("opens %s, verifies all attachments and keeps a stable second save", file => {
  const raw = readFileSync(new URL(file, directory), "utf8");
  const input = JSON.parse(raw);
  const first = parseDocument(raw);
  const when = new Date("2026-12-20T00:00:00Z");
  const encoded = serializeDocument(first.doc, when, first.assets, first.fonts);
  const reopened = parseDocument(encoded);
  expect(first.droppedItems + reopened.droppedItems).toBe(0);
  const identity = ({ id, type, text }: { id: string; type: string; text?: string }) => [id, type, text];
  expect(reopened.doc.items.map(identity)).toEqual(input.items.map(identity));
  expect(reopened.doc.spots?.map(s => s.id) ?? []).toEqual(input.spots?.map((s: { id: string }) => s.id) ?? []);
  const { images, fonts } = manifest(reopened.doc);
  for (const name of [...images, ...fonts]) {
    const bytes = reopened.assets[name] ?? reopened.fonts[name];
    expect(bytes, name).toBeTruthy();
    expect(bytes === (input.assets?.[name] ?? input.fonts?.[name]), name).toBe(true);
    const hash = createHash("sha256").update(Buffer.from(bytes, "base64")).digest("hex");
    expect(hash.startsWith(name.split(".")[0]), name).toBe(true);
  }
  expect(serializeDocument(reopened.doc, when, reopened.assets, reopened.fonts) === encoded).toBe(true);
});
