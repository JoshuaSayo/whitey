import { describe, expect, it } from "vitest";
import { lettering } from "./lettering";
import { DOC_VERSION, type ImageItem, type Item, type LetterKind, type LinkItem, type NoteItem, type ShapeItem, type StrokeItem, type TextItem } from "./types";
import { migrate, parseDocument, sanitizeItem, serializeDocument, createDocument } from "./document";
import { canFlip, flipItem, flipItems, itemBBox, linkBadgeAt, linkBadgeCenter, linkOf } from "./geometry";
import {
  cardSize,
  cleanUrl,
  decodeEntities,
  fallbackImage,
  hostOf,
  linkKind,
  oembedUrl,
  parseLinkPage,
  parseOembed,
  pastedUrl,
  placeholderTitle,
  siteName,
  typedUrl,
  youtubeId,
} from "./links";
import { referencedAssets } from "./assets";
import { findMatches } from "./find";
import { itemLabel } from "./layers";
import { plainTextOf } from "./paste";
import { describeSummary, summarizeItems } from "./summary";

const PIC = `${"a".repeat(64)}.png`;
const PREVIEW = `${"b".repeat(64)}.jpg`;

const image = (extra: Partial<ImageItem> = {}): ImageItem => ({ id: "i1", type: "image", x: 0, y: 0, w: 100, h: 50, src: PIC, ...extra });
const card = (extra: Partial<LinkItem> = {}): LinkItem => ({
  id: "k1",
  type: "link",
  x: 10,
  y: 20,
  w: 320,
  h: 264,
  url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  title: "A song",
  ...extra,
});
const note = (extra: Partial<NoteItem> = {}): NoteItem => ({ id: "n1", type: "note", x: 0, y: 0, w: 200, h: 100, text: "hi", color: "#fff3b0", fontSize: 20, ...extra });
const text = (extra: Partial<TextItem> = {}): TextItem => ({ id: "t1", type: "text", x: 0, y: 0, w: 100, h: 30, text: "words", color: "#000000", fontSize: 24, ...extra });
const stroke = (points: number[]): StrokeItem => ({ id: "s1", type: "stroke", color: "#000000", width: 2, pressure: false, points });

describe("web addresses", () => {
  it("keeps only clean http(s) links", () => {
    expect(cleanUrl("https://example.com/a?b=1")).toBe("https://example.com/a?b=1");
    expect(cleanUrl("  www.pinterest.com/pin/123 ")).toBe("https://www.pinterest.com/pin/123");
    expect(cleanUrl("https://user:secret@example.com/")).toBe("https://example.com/");
    expect(cleanUrl("javascript:alert(1)")).toBeNull();
    expect(cleanUrl("file:///C:/secret.txt")).toBeNull();
    expect(cleanUrl("mailto:me@example.com")).toBeNull();
    expect(cleanUrl("https://nodot")).toBeNull();
    expect(cleanUrl("two words")).toBeNull();
    expect(cleanUrl(`https://example.com/${"x".repeat(3000)}`)).toBeNull();
    expect(cleanUrl(42)).toBeNull();
  });

  it("makes a card only from an address pasted on its own", () => {
    expect(pastedUrl("https://youtu.be/dQw4w9WgXcQ\n")).toBe("https://youtu.be/dQw4w9WgXcQ");
    expect(pastedUrl("www.wattpad.com/story/1")).toBe("https://www.wattpad.com/story/1");
    expect(pastedUrl("see https://example.com")).toBeNull();
    expect(pastedUrl("example.com")).toBeNull();
    expect(pastedUrl("Chapter 1. It was late.")).toBeNull();
  });

  it("adds https:// when she types an address without it", () => {
    expect(typedUrl("archiveofourown.org/works/1")).toBe("https://archiveofourown.org/works/1");
    expect(typedUrl("http://example.com")).toBe("http://example.com/");
    expect(typedUrl("javascript:alert(1)")).toBeNull();
    expect(typedUrl("   ")).toBeNull();
  });

  it("names sites and kinds of links", () => {
    expect(siteName("https://m.youtube.com/watch?v=x")).toBe("YouTube");
    expect(siteName("https://music.youtube.com/watch?v=x")).toBe("YouTube Music");
    expect(siteName("https://pin.it/abc")).toBe("Pinterest");
    expect(siteName("https://www.pinterest.ph/pin/1/")).toBe("Pinterest");
    expect(siteName("https://open.spotify.com/track/1")).toBe("Spotify");
    expect(siteName("https://archiveofourown.org/works/1")).toBe("archiveofourown.org");
    expect(hostOf("not a url")).toBe("");
    expect(linkKind("https://youtu.be/x")).toBe("video");
    expect(linkKind("https://open.spotify.com/track/1")).toBe("music");
    expect(linkKind("https://music.youtube.com/watch?v=x")).toBe("music");
    expect(linkKind("https://www.pinterest.com/pin/1/")).toBe("pin");
    expect(linkKind("https://archiveofourown.org/works/1")).toBe("story");
    expect(linkKind("https://example.com")).toBe("page");
  });

  it("finds YouTube video ids and oEmbed addresses", () => {
    expect(youtubeId("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10")).toBe("dQw4w9WgXcQ");
    expect(youtubeId("https://youtu.be/dQw4w9WgXcQ?si=abc")).toBe("dQw4w9WgXcQ");
    expect(youtubeId("https://www.youtube.com/shorts/abcdefghijk")).toBe("abcdefghijk");
    expect(youtubeId("https://www.youtube.com/@channel")).toBeNull();
    expect(youtubeId("https://example.com/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(oembedUrl("https://youtu.be/dQw4w9WgXcQ")).toBe(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent("https://youtu.be/dQw4w9WgXcQ")}`);
    expect(oembedUrl("https://open.spotify.com/track/1")).toContain("open.spotify.com/oembed?url=");
    expect(oembedUrl("https://www.pinterest.com/pin/1/")).toBeNull();
    expect(fallbackImage("https://youtu.be/dQw4w9WgXcQ")).toBe("https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg");
    expect(fallbackImage("https://example.com")).toBeNull();
  });
});

describe("reading what a page says about itself", () => {
  it("reads oEmbed answers", () => {
    const info = parseOembed(JSON.stringify({ title: "Song &amp; Dance", author_name: "The Band", thumbnail_url: "https://i.ytimg.com/vi/x/hqdefault.jpg" }));
    expect(info).toEqual({ title: "Song & Dance", by: "The Band", image: "https://i.ytimg.com/vi/x/hqdefault.jpg" });
    expect(parseOembed("not json")).toEqual({});
    expect(parseOembed(JSON.stringify({ thumbnail_url: "javascript:x" }))).toEqual({});
  });

  it("prefers Open Graph tags, then Twitter tags, then <title>", () => {
    const html = `<!doctype html><html><head>
      <title>Plain title</title>
      <meta name="twitter:title" content="Twitter title">
      <meta property="og:title" content="Chapter 3: The &quot;Storm&quot; &#8212; Part 1" />
      <meta property='og:image' content='/covers/3.jpg'>
      <meta name="author" content="Some Writer">
      </head><body><meta property="og:title" content="ignored"></body></html>`;
    expect(parseLinkPage(html, "https://example.com/works/3")).toEqual({
      title: 'Chapter 3: The "Storm" — Part 1',
      by: "Some Writer",
      image: "https://example.com/covers/3.jpg",
    });
  });

  it("falls back to <title> and rel=image_src, and survives pages with nothing", () => {
    expect(parseLinkPage(`<head><title>\n  Just a  title </title><link rel="image_src" href="//cdn.example.com/a.png"></head>`, "https://example.com/")).toEqual({
      title: "Just a title",
      image: "https://cdn.example.com/a.png",
    });
    expect(parseLinkPage("", "https://example.com/")).toEqual({});
    expect(parseLinkPage(`<meta property="og:image" content="javascript:alert(1)">`, "https://example.com/")).toEqual({});
  });

  it("decodes character references", () => {
    expect(decodeEntities("Tom &amp; Jerry &#39;s &#x1F600; &hellip; &bogus;")).toBe("Tom & Jerry 's 😀 … &bogus;");
  });

  it("shows a short address until a title arrives", () => {
    expect(placeholderTitle("https://www.example.com/a/")).toBe("example.com/a");
    expect(placeholderTitle(`https://example.com/${"x".repeat(200)}`).length).toBe(90);
    expect(cardSize(true).h).toBeGreaterThan(cardSize(false).h);
  });
});

describe("format 7", () => {
  it("upgrades a format 6 board without changing anything", () => {
    const v6 = { format: "whitey", version: 6, items: [image(), note()], view: { x: 0, y: 0, zoom: 1 }, meta: {} };
    const up = migrate(structuredClone(v6), undefined, 7);
    expect(up.version).toBe(7);
    expect(up.items).toEqual(v6.items);
    expect(DOC_VERSION).toBeGreaterThanOrEqual(7);
    const res = parseDocument(JSON.stringify(v6));
    expect(res.migratedFrom).toBe(6);
    expect(res.doc.items).toEqual([image(), note()]);
  });

  it("keeps link cards, links, flips and see-through pictures through a save", () => {
    const doc = createDocument();
    doc.items = [
      card({ by: "Channel", preview: PREVIEW, rot: 0.5 }),
      image({ flipX: true, opacity: 0.4, link: "https://example.com/" }),
      note({ link: "https://archiveofourown.org/works/1" }),
      text({ link: "https://example.com/t" }),
    ];
    const back = parseDocument(serializeDocument(doc)).doc.items;
    expect(back).toEqual(doc.items);
    expect(back[1]).toMatchObject({ flipX: true, opacity: 0.4 });
  });

  it("drops bad links and cards without a web address", () => {
    expect(sanitizeItem({ ...note(), link: "javascript:alert(1)" })).toEqual(note());
    expect(sanitizeItem({ ...image(), flipX: "yes", flipY: 1, opacity: 2 })).toEqual(image());
    expect(sanitizeItem({ ...card(), url: "file:///C:/x" })).toBeNull();
    expect(sanitizeItem({ ...card(), w: 0 })).toBeNull();
    expect(sanitizeItem({ ...card(), title: "  ", preview: "../../evil.png" })).toEqual({ ...card(), title: "youtube.com/watch?v=dQw4w9WgXcQ" });
    expect(sanitizeItem({ ...stroke([0, 0, 0.5]), link: "https://example.com" })).not.toHaveProperty("link");
  });

  it("carries a card's preview picture in board copies and exports", () => {
    expect(referencedAssets([card({ preview: PREVIEW }), image()]).sort()).toEqual([PIC, PREVIEW].sort());
  });
});

describe("flip", () => {
  it("mirrors ink across a line", () => {
    const s = flipItem(stroke([0, 0, 0.5, 10, 5, 0.6]), "x", 20) as StrokeItem;
    expect(s.points).toEqual([40, 0, 0.5, 30, 5, 0.6]);
    const v = flipItem(stroke([0, 0, 0.5, 10, 5, 0.6]), "y", 0) as StrokeItem;
    expect(v.points).toEqual([0, 0, 0.5, 10, -5, 0.6]);
  });

  it("mirrors shapes and their turn", () => {
    const arrow: ShapeItem = { id: "a", type: "shape", kind: "arrow", x1: 0, y1: 0, x2: 10, y2: 4, color: "#000", width: 2, fill: false };
    expect(flipItem(arrow, "x", 5)).toMatchObject({ x1: 10, x2: 0, y1: 0, y2: 4 });
    const rect: ShapeItem = { ...arrow, kind: "rect", rot: 0.3 };
    expect(flipItem(rect, "x", 5)).toMatchObject({ rot: -0.3 });
  });

  it("flips a picture's pixels and twice gives it back", () => {
    const once = flipItem(image({ rot: 0.2 }), "x", 50) as ImageItem;
    expect(once).toMatchObject({ flipX: true, rot: -0.2, x: 0 });
    const twice = flipItem(once, "x", 50);
    expect(twice).toEqual(image({ rot: 0.2 }));
    expect(flipItem(image(), "y", 25)).toMatchObject({ flipY: true, y: 0 });
  });

  it("never mirrors the words of notes, text and link cards, only where they are", () => {
    const n = flipItem(note({ x: 0 }), "x", 300) as NoteItem;
    expect(n).toMatchObject({ x: 400, text: "hi" });
    expect(n).not.toHaveProperty("flipX");
    expect(canFlip([note()])).toBe(false);
    expect(canFlip([text()])).toBe(false);
    const balloon = (kind: LetterKind) => text({ letter: lettering(kind) });
    expect(canFlip([balloon("message")])).toBe(true);
    expect(canFlip([balloon("speech")])).toBe(true);
    expect(canFlip([balloon("system")])).toBe(false);
    expect(flipItem(balloon("message"), "x", 0)).toMatchObject({ letter: { tx: 1 - lettering("message").tx } });
    expect(canFlip([card()])).toBe(false);
    expect(canFlip([image()])).toBe(true);
    expect(canFlip([note(), text({ id: "t2" })])).toBe(true);
    expect(canFlip([])).toBe(false);
  });

  it("flips a group as one piece across its middle", () => {
    const items: Item[] = [image({ x: 0, w: 100 }), note({ id: "n", x: 200, w: 100 })];
    const out = flipItems(items, new Set(["i1", "n"]), "x");
    expect(out[0]).toMatchObject({ x: 200, flipX: true });
    expect(out[1]).toMatchObject({ x: 0 });
    expect(flipItems(items, new Set(), "x")).toBe(items);
  });
});

describe("links on the board", () => {
  it("prefers the nearest visible marker when two small notes share touch padding", () => {
    const left = note({ w: 16, h: 14, jump: { kind: "frame", id: "a" } });
    const right = note({ id: "n2", x: 18, w: 16, h: 14, jump: { kind: "frame", id: "b" } });
    const centre = linkBadgeCenter(left, 20)!;
    expect(linkBadgeAt([left, right], centre, 19, 20)).toBe(left);
    expect(linkBadgeAt([left, right], linkBadgeCenter(right, 20)!, 19, 20)).toBe(right);
    const copy = { ...left, id: "copy" };
    expect(linkBadgeAt([left, copy], centre, 19, 20)).toBe(copy);
  });

  it("knows which items open a link and where their button is", () => {
    expect(linkOf(card())).toBe(card().url);
    expect(linkOf(note())).toBeUndefined();
    expect(linkOf(note({ link: "https://example.com/" }))).toBe("https://example.com/");
    expect(linkBadgeCenter(note())).toBeNull();
    expect(linkBadgeCenter(card())).toEqual({ x: 330, y: 20 });
    expect(linkBadgeCenter(card(), 20)).toEqual({ x: 310, y: 40 });
    const line: ShapeItem = { id: "l", type: "shape", kind: "line", x1: 0, y1: 0, x2: 50, y2: 60, color: "#000", width: 2, fill: false, link: "https://example.com/" };
    expect(linkBadgeCenter(line)).toEqual({ x: 50, y: 60 });
    const inset = linkBadgeCenter(line, 10)!;
    expect(Math.hypot(inset.x - 50, inset.y - 60)).toBeCloseTo(14);
    expect(linkBadgeAt([card(), card({ id: "k2", hidden: true })], { x: 332, y: 22 }, 5)?.id).toBe("k1");
    expect(linkBadgeAt([card()], { x: 100, y: 100 }, 5)).toBeUndefined();
  });

  it("turns the button with a turned card", () => {
    const c = linkBadgeCenter(card({ x: 0, y: 0, w: 100, h: 100, rot: Math.PI / 2 }))!;
    expect(c.x).toBeCloseTo(100);
    expect(c.y).toBeCloseTo(100);
    expect(itemBBox(card())).toEqual({ minX: 10, minY: 20, maxX: 330, maxY: 284 });
  });

  it("is found, named, counted and copied", () => {
    const items: Item[] = [card({ title: "Rainy day playlist", by: "Lofi Girl" }), note({ text: "plan" })];
    expect(findMatches(items, "rainy").map((m) => m.kind)).toEqual(["link"]);
    expect(findMatches(items, "lofi")).toHaveLength(1);
    expect(findMatches(items, "dQw4w9")[0].snippet).toContain("youtube.com");
    expect(itemLabel(items[0])).toBe("Link: Rainy day playlist");
    expect(describeSummary(summarizeItems(items))).toBe("1 note · 1 link");
    expect(plainTextOf(items)).toBe(`${card().url}\n\nplan`);
  });
});
