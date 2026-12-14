// Links (v0.1.22, format 7): web addresses on the board. A pasted address becomes a
// link card (title, site, preview picture); notes, text boxes, pictures and shapes
// can carry a link too. Nothing here touches the network: the app fetches the page
// through the platform and these functions read what came back.

/** Longest address kept (longer ones are almost always tracking junk or a mistake). */
export const MAX_URL = 2048;
/** Link card size in board units at 100% zoom (it scales like a picture). */
export const CARD_W = 320;
/** The preview picture's share of a card: a 16:9 strip on top. */
export const CARD_PREVIEW_H = 180;
/** The words under the preview: title (two lines) and the site's name. */
export const CARD_TEXT_H = 84;

/**
 * A clean http(s) address, or null. Adds https:// to "www.…" addresses, drops any
 * user name and password, and refuses other kinds (file:, javascript:, mailto: …).
 */
export function cleanUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let t = raw.trim();
  if (!t || t.length > MAX_URL || /\s/.test(t)) return null;
  if (/^www\.[^\s/]+\.[^\s/]+/i.test(t)) t = `https://${t}`;
  let u: URL;
  try {
    u = new URL(t);
  } catch {
    return null;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  if (!u.hostname || (!u.hostname.includes(".") && u.hostname !== "localhost")) return null;
  u.username = "";
  u.password = "";
  const out = u.href;
  return out.length > MAX_URL ? null : out;
}

/** Does pasted text look like one web address on its own (so it becomes a link card)? */
export function pastedUrl(text: string): string | null {
  const t = text.trim();
  if (!/^(https?:\/\/|www\.)/i.test(t)) return null;
  return cleanUrl(t);
}

/** The address with "https://" typed for her when she leaves it out ("youtube.com/…"). */
export function typedUrl(text: string): string | null {
  const t = text.trim();
  if (!t) return null;
  if (/^https?:\/\//i.test(t)) return cleanUrl(t);
  // Another kind of address (mailto:, javascript:, file:) is not a web link.
  if (/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(t)) return null;
  return cleanUrl(`https://${t}`);
}

/** The host without "www." or "m.", e.g. "youtube.com". */
export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^(www|m|mobile)\./i, "").toLowerCase();
  } catch {
    return "";
  }
}

const isHost = (host: string, ...domains: string[]) => domains.some((d) => host === d || host.endsWith(`.${d}`));

/** Friendly names for sites she is likely to paste; anything else shows its address. */
export function siteName(url: string): string {
  const h = hostOf(url);
  if (isHost(h, "youtube.com", "youtu.be", "youtube-nocookie.com")) return h.startsWith("music.") ? "YouTube Music" : "YouTube";
  if (isHost(h, "pinterest.com", "pin.it") || /(^|\.)pinterest\.[a-z.]+$/.test(h)) return "Pinterest";
  if (isHost(h, "spotify.com", "spotify.link")) return "Spotify";
  if (isHost(h, "soundcloud.com")) return "SoundCloud";
  if (isHost(h, "music.apple.com")) return "Apple Music";
  if (isHost(h, "vimeo.com")) return "Vimeo";
  if (isHost(h, "tiktok.com")) return "TikTok";
  if (isHost(h, "instagram.com")) return "Instagram";
  if (isHost(h, "tumblr.com")) return "Tumblr";
  if (isHost(h, "wattpad.com")) return "Wattpad";
  if (isHost(h, "x.com", "twitter.com")) return "X";
  if (isHost(h, "webtoons.com")) return "WEBTOON";
  return h;
}

export type LinkKind = "video" | "music" | "pin" | "story" | "page";

/** What kind of thing the link is, for the small badge on its card. */
export function linkKind(url: string): LinkKind {
  const h = hostOf(url);
  if (h.startsWith("music.youtube.") || isHost(h, "spotify.com", "spotify.link", "soundcloud.com", "music.apple.com", "bandcamp.com")) return "music";
  if (isHost(h, "youtube.com", "youtu.be", "vimeo.com", "tiktok.com", "twitch.tv", "dailymotion.com")) return "video";
  if (isHost(h, "pinterest.com", "pin.it") || /(^|\.)pinterest\.[a-z.]+$/.test(h)) return "pin";
  if (isHost(h, "archiveofourown.org", "ao3.org", "wattpad.com", "fanfiction.net", "webtoons.com", "tapas.io", "royalroad.com", "quotev.com")) return "story";
  return "page";
}

/** The video id of a YouTube address (watch, youtu.be, shorts, embed, live), or null. */
export function youtubeId(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const h = u.hostname.replace(/^(www|m|music)\./, "");
  const ok = (id: string | null | undefined) => (id && /^[A-Za-z0-9_-]{6,20}$/.test(id) ? id : null);
  if (h === "youtu.be") return ok(u.pathname.split("/")[1]);
  if (h !== "youtube.com" && h !== "youtube-nocookie.com") return null;
  if (u.pathname === "/watch") return ok(u.searchParams.get("v"));
  const m = /^\/(shorts|embed|live|v)\/([^/?#]+)/.exec(u.pathname);
  return m ? ok(m[2]) : null;
}

/**
 * Sites that describe a link best through oEmbed (a small JSON with the title,
 * who made it and a picture): YouTube, Vimeo, Spotify, SoundCloud and TikTok.
 */
export function oembedUrl(url: string): string | null {
  const h = hostOf(url);
  const q = encodeURIComponent(url);
  if (youtubeId(url)) return `https://www.youtube.com/oembed?format=json&url=${q}`;
  if (isHost(h, "vimeo.com")) return `https://vimeo.com/api/oembed.json?url=${q}`;
  if (isHost(h, "open.spotify.com")) return `https://open.spotify.com/oembed?url=${q}`;
  if (isHost(h, "soundcloud.com")) return `https://soundcloud.com/oembed?format=json&url=${q}`;
  if (isHost(h, "tiktok.com")) return `https://www.tiktok.com/oembed?url=${q}`;
  return null;
}

/** What a page says about itself. */
export interface LinkInfo {
  title?: string;
  /** A channel, artist or author, when the site names one. */
  by?: string;
  /** The preview picture's address. */
  image?: string;
}

const cleanText = (s: unknown, max = 200): string | undefined => {
  if (typeof s !== "string") return undefined;
  const t = decodeEntities(s).replace(/\s+/g, " ").trim();
  if (!t) return undefined;
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};

/** Read an oEmbed answer. */
export function parseOembed(json: string): LinkInfo {
  let raw: any;
  try {
    raw = JSON.parse(json);
  } catch {
    return {};
  }
  if (!raw || typeof raw !== "object") return {};
  const image = cleanUrl(raw.thumbnail_url);
  return {
    ...(cleanText(raw.title) ? { title: cleanText(raw.title) } : {}),
    ...(cleanText(raw.author_name, 80) ? { by: cleanText(raw.author_name, 80) } : {}),
    ...(image ? { image } : {}),
  };
}

const NAMED: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  hellip: "…",
  mdash: "—",
  ndash: "–",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  middot: "·",
  bull: "•",
  copy: "©",
  reg: "®",
  trade: "™",
};

/** Turn HTML character references (&amp; &#39; &#x2014; …) back into characters. */
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, ref: string) => {
    if (ref[0] === "#") {
      const code = ref[1] === "x" || ref[1] === "X" ? parseInt(ref.slice(2), 16) : parseInt(ref.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
    }
    return NAMED[ref.toLowerCase()] ?? all;
  });
}

/** Attributes of one HTML tag, names in lower case. */
function attributes(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(tag))) out[m[1].toLowerCase()] = m[3] ?? m[4] ?? m[5] ?? "";
  return out;
}

/**
 * Read a page's title, author and preview picture from its HTML head: Open Graph
 * and Twitter card tags first, then <title> and rel="image_src". Relative picture
 * addresses are resolved against the page's own address.
 */
export function parseLinkPage(html: string, pageUrl: string): LinkInfo {
  // Only the head matters, and big pages are cut short anyway.
  const headEnd = html.search(/<\/head\s*>|<body[\s>]/i);
  const head = headEnd > 0 ? html.slice(0, headEnd) : html.slice(0, 300_000);
  const meta: Record<string, string> = {};
  let image: string | undefined;
  for (const m of head.matchAll(/<(meta|link)\b[^>]*>/gi)) {
    const a = attributes(m[0]);
    if (m[1].toLowerCase() === "link") {
      if ((a.rel ?? "").toLowerCase().split(/\s+/).includes("image_src") && a.href && !image) image = a.href;
      continue;
    }
    const key = (a.property ?? a.name ?? a.itemprop ?? "").toLowerCase();
    if (key && a.content !== undefined && !(key in meta)) meta[key] = a.content;
  }
  const titleTag = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1];
  const title = cleanText(meta["og:title"]) ?? cleanText(meta["twitter:title"]) ?? cleanText(titleTag);
  const by = cleanText(meta["author"], 80) ?? cleanText(meta["article:author"], 80);
  const rawImage =
    meta["og:image:secure_url"] ?? meta["og:image"] ?? meta["og:image:url"] ?? meta["twitter:image"] ?? meta["twitter:image:src"] ?? meta["image"] ?? image;
  let img: string | null = null;
  if (rawImage) {
    try {
      img = cleanUrl(new URL(decodeEntities(rawImage.trim()), pageUrl).href);
    } catch {
      img = null;
    }
  }
  return {
    ...(title ? { title } : {}),
    ...(by && !/^https?:/i.test(by) ? { by } : {}),
    ...(img ? { image: img } : {}),
  };
}

/** A picture to try when a site's page and oEmbed give none (YouTube's own thumbnails). */
export function fallbackImage(url: string): string | null {
  const id = youtubeId(url);
  return id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null;
}

/** The title a card shows before (or without) the page's own: the address, shortened. */
export function placeholderTitle(url: string): string {
  let t = url.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "");
  try {
    t = decodeURI(t);
  } catch {
    // keep it as it is
  }
  return t.length > 90 ? `${t.slice(0, 89)}…` : t;
}

/** A new card's size in board units: a preview strip on top when there is a picture. */
export function cardSize(hasPreview: boolean): { w: number; h: number } {
  return { w: CARD_W, h: (hasPreview ? CARD_PREVIEW_H : 0) + CARD_TEXT_H };
}
