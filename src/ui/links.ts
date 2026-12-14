// Link cards (v0.1.22): a pasted web address becomes a card; its title and preview
// picture are fetched through the platform and saved with the board, so the card
// still looks right offline. Open shows the link in her browser; nothing plays here.

import type { AssetStore } from "../editor/assets";
import { screenToWorld } from "../editor/camera";
import type { Editor } from "../editor/editor";
import { newId } from "../model/ids";
import {
  CARD_PREVIEW_H,
  CARD_TEXT_H,
  CARD_W,
  cardSize,
  fallbackImage,
  oembedUrl,
  parseLinkPage,
  parseOembed,
  placeholderTitle,
  type LinkInfo,
} from "../model/links";
import type { LinkItem, Vec } from "../model/types";
import type { Platform } from "../platform/platform";

export interface LinkHooks {
  toast(text: string, ms?: number): void;
  /** Called after adding a card switched to the Select tool. */
  onToolChanged(): void;
}

/** The undo step that adds a card; its title and picture join it when they arrive. */
const ADD_LABEL = "Add link";

export class LinkController {
  /** Cards whose title and picture are on their way (so a second request waits). */
  private readonly loading = new Set<string>();

  constructor(
    private readonly editor: Editor,
    private readonly assets: AssetStore,
    private readonly platform: Platform,
    private readonly hooks: LinkHooks,
  ) {}

  /** Is this card still getting its title and picture? */
  isLoading(id: string): boolean {
    return this.loading.has(id);
  }

  /**
   * Add a card for `url` centered on `at` (the middle of the screen when null),
   * select it, and fetch its title and preview picture.
   */
  addCard(url: string, at: Vec | null = null): LinkItem | null {
    const ed = this.editor;
    if (ed.readOnly) return null;
    const z = ed.view.zoom;
    const { w, h } = cardSize(false);
    const c = at ?? screenToWorld(ed.view, ed.viewportW / 2, ed.viewportH / 2);
    const card: LinkItem = { id: newId("k"), type: "link", x: c.x - w / z / 2, y: c.y - h / z / 2, w: w / z, h: h / z, url, title: placeholderTitle(url) };
    if (ed.tool !== "lasso") {
      ed.setTool("lasso");
      this.hooks.onToolChanged();
    }
    ed.commit([...ed.items, card], ADD_LABEL, [card.id]);
    ed.revealItems([card.id]);
    void this.fill(card.id, url, true);
    return card;
  }

  /** Fetch the card's title and picture again (the page changed, or it was offline before). */
  refresh(id: string): void {
    const card = this.editor.items.find((i): i is LinkItem => i.id === id && i.type === "link");
    if (card) void this.fill(id, card.url, false);
  }

  /** Open a link in her browser. */
  async open(url: string): Promise<void> {
    try {
      await this.platform.openUrl(url);
      this.hooks.toast("Opening in your browser…", 1800);
    } catch (err) {
      console.error("open link failed", err);
      this.hooks.toast(`The link could not be opened (${String(err)}).`, 4000);
    }
  }

  private async fill(id: string, url: string, justAdded: boolean): Promise<void> {
    if (this.loading.has(id)) return;
    this.loading.add(id);
    try {
      const info = await this.describe(url);
      let preview: string | undefined;
      const image = info.image ?? fallbackImage(url);
      if (image) {
        try {
          const blob = await this.platform.fetchPicture(image);
          preview = (await this.assets.add(blob)).name;
        } catch (err) {
          console.warn("link preview picture failed", err);
        }
      }
      const changed = this.editor.patchItem(
        id,
        (it) => {
          if (it.type !== "link" || it.url !== url) return it;
          const { by: _b, preview: _p, ...rest } = it;
          const next: LinkItem = {
            ...rest,
            title: info.title ?? it.title,
            ...(info.by ? { by: info.by } : {}),
            ...(preview ? { preview } : {}),
          };
          // The card grows a picture strip on top, keeping its width (and its middle where it was).
          const s = it.w / CARD_W;
          const hadStrip = !!it.preview;
          if (!!preview !== hadStrip) {
            const h = (preview ? CARD_PREVIEW_H + CARD_TEXT_H : CARD_TEXT_H) * s;
            return { ...next, h, y: it.y + it.h / 2 - h / 2 };
          }
          return next;
        },
        "Link preview",
        justAdded ? ADD_LABEL : undefined,
      );
      if (!info.title && !preview) this.hooks.toast("Couldn't get this link's title and picture (offline, or the site said no). The card still opens it.", 4500);
      else if (!changed && !justAdded) this.hooks.toast("The card is up to date.", 1800);
    } catch (err) {
      console.warn("link preview failed", err);
      this.hooks.toast("Couldn't get this link's title and picture (offline, or the site said no). The card still opens it.", 4500);
    } finally {
      this.loading.delete(id);
    }
  }

  /** What the site says about the link: oEmbed for the sites that have it, else the page's own tags. */
  private async describe(url: string): Promise<LinkInfo> {
    const oembed = oembedUrl(url);
    if (oembed) {
      try {
        const info = parseOembed((await this.platform.fetchPage(oembed)).text);
        if (info.title) return info;
      } catch (err) {
        console.warn("oEmbed failed, reading the page instead", err);
      }
    }
    const page = await this.platform.fetchPage(url);
    // A link straight to a picture: the picture is its own preview.
    if (/^image\//i.test(page.contentType)) return { image: page.url };
    return parseLinkPage(page.text, page.url);
  }
}
