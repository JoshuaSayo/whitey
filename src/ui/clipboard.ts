import { EXCALIDRAW_RE } from "../editor/excalidraw-import";
import { frameMembers } from "../model/board-frames";
import { omittedClipboardPng } from "../platform/clipboard";
import { captureInPanel } from "../model/masks";
import { reconcileMap } from "../model/mindmap";
import { isHidden } from "../model/types";
import { looksLikeFont } from "./fonts";
import { AssetError, type AssetStore } from "../editor/assets";
import { isSvg } from "../editor/svg";
import { screenToWorld, visibleWorldRect } from "../editor/camera";
import { PEN_COLORS, type Editor } from "../editor/editor";
import { bboxIntersects, itemsBBox } from "../model/geometry";
import { newId } from "../model/ids";
import { pastedUrl } from "../model/links";
import {
  CLIP_MIME,
  cleanPastedText,
  parseClip,
  pasteOffset,
  plainTextOf,
  serializeClip,
  translateAll,
  withNewIds,
} from "../model/paste";
import type { ImageItem, Item, TextItem, Vec } from "../model/types";
import type { Renderer } from "../render/renderer";

export interface ClipboardHooks {
  board(): string;
  /** True while typing somewhere, or when a dialog is open: leave the clipboard alone. */
  blocked(): boolean;
  toast(text: string, ms?: number): void;
  /** Called after a paste switched to the Select tool. */
  onToolChanged(): void;
  /** Font fields for new text (the default font in Preferences > Fonts). */
  newTextFont(): { font?: string; fontName?: string };
  /** Font files dropped on the board: add them to her fonts. */
  addFontFiles(files: File[]): void;
  /** A pasted or dropped web address: make a link card for it. */
  pasteOutline?(text: string): boolean;
  pastePdf(file: File, at: Vec | null): void;
  openExcalidraw(file: File): void;
  pasteLink(url: string, at: Vec | null): void;
}

/** Pasted text starts at this on-screen size. */
const TEXT_SCREEN_PX = 24;
/** Paste offset between repeated pastes, in screen pixels. */
const STEP_PX = 24;

/**
 * Ctrl+C / Ctrl+X / Ctrl+V and drag-and-drop. Pictures and text from other apps
 * become new image and text layers; items copied inside Whitey paste as copies.
 * Every paste is one undo step, and the pasted layers end up selected.
 */
export class ClipboardController {
  constructor(
    private readonly editor: Editor,
    private readonly renderer: Renderer,
    private readonly assets: AssetStore,
    private readonly stage: HTMLElement,
    private readonly hooks: ClipboardHooks,
  ) {
    document.addEventListener("copy", (e) => this.onCopy(e, false));
    document.addEventListener("cut", (e) => this.onCopy(e, true));
    document.addEventListener("paste", (e) => this.onPaste(e));
    stage.addEventListener("dragover", (e) => {
      if (this.editor.readOnly || !e.dataTransfer) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
    });
    stage.addEventListener("drop", (e) => this.onDrop(e));
    // A file dropped anywhere else must not make the window open (navigate to) it.
    document.addEventListener("dragover", (e) => {
      if (!e.defaultPrevented) {
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = "none";
      }
    });
    document.addEventListener("drop", (e) => e.preventDefault());
  }

  private ignore(e: Event): boolean {
    if (this.hooks.blocked()) return true;
    const t = e.target as HTMLElement | null;
    return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
  }

  private onCopy(e: ClipboardEvent, cut: boolean): void {
    if (this.ignore(e) || !e.clipboardData) return;
    // Words highlighted on the page (in the Help guide, say) copy as normal text.
    const highlighted = document.getSelection();
    if (highlighted && !highlighted.isCollapsed && highlighted.toString().trim()) return;
    const ed = this.editor;
    const ids = frameMembers(ed.items, ed.selection);
    const sel = ed.items.filter(i => ids.has(i.id));
    if (sel.length === 0) return;
    e.preventDefault();
    e.clipboardData.setData(CLIP_MIME, serializeClip(sel));
    const text = plainTextOf(sel);
    if (text) e.clipboardData.setData("text/plain", text);
    if (cut && !ed.readOnly) {
      ed.selectExact(ids);
      ed.deleteSelection();
    }
  }

  private onPaste(e: ClipboardEvent): void {
    if (this.ignore(e) || !e.clipboardData || this.editor.readOnly) return;
    e.preventDefault();
    const png = omittedClipboardPng(e);
    if (!png) {
      void this.pasteData(e.clipboardData, null);
      return;
    }
    const board = this.hooks.board();
    void png.then(file => {
      if (file) return this.pasteImages([file], null, board);
    }).catch(err => this.hooks.toast(String(err), 4000));
  }

  private onDrop(e: DragEvent): void {
    if (!e.dataTransfer || this.editor.readOnly) return;
    e.preventDefault();
    // Save the words being typed first: what is dropped becomes the selection.
    const typing = document.activeElement;
    if (typing instanceof HTMLElement && (typing instanceof HTMLTextAreaElement || typing.isContentEditable) && this.stage.contains(typing)) typing.blur();
    const r = this.stage.getBoundingClientRect();
    const at = screenToWorld(this.editor.view, e.clientX - r.left, e.clientY - r.top);
    void this.pasteData(e.dataTransfer, at);
  }

  /** Let her choose picture files (the Picture tool, or + Add > Picture). They land around `at`, else in the middle of the view. */
  pickPictures(at: Vec | null = null): void {
    const board = this.hooks.board();
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/png,image/jpeg,image/gif,image/webp,image/bmp,image/svg+xml,.svg";
    input.multiple = true;
    input.onchange = () => {
      const files = [...(input.files ?? [])].filter(isPicture);
      if (files.length) void this.pasteImages(files, at, board);
    };
    input.click();
  }

  /** Paste from a clipboard or a drop. `at` is the drop point; null pastes in view. */
  async pasteData(dt: DataTransfer, at: Vec | null): Promise<void> {
    const clip = dt.getData(CLIP_MIME);
    const items = clip ? parseClip(clip) : null;
    if (items) {
      this.pasteItems(items, at);
      return;
    }
    const pdfs = [...(dt.files ?? [])].filter(f => f.type === "application/pdf" || /\.pdf$/i.test(f.name));
    if (pdfs.length) {
      if (pdfs.length > 1) this.hooks.toast("Choose one PDF at a time.", 3500);
      else this.hooks.pastePdf(pdfs[0], at);
      return;
    }
    const drawing = [...(dt.files ?? [])].find((f) => EXCALIDRAW_RE.test(f.name));
    if (drawing) {
      this.hooks.openExcalidraw(drawing);
      return;
    }
    const images = imageFiles(dt);
    const plain = dt.getData("text/plain") ?? "";
    if (!at && this.hooks.pasteOutline?.(plain)) return;
    const text = cleanPastedText(plain);
    // Office apps put a picture of the copied text on the clipboard too: when
    // there is text, the text is what she meant to paste.
    if (images.length > 0 && !text) {
      await this.pasteImages(images, at);
      return;
    }
    if (text) {
      // A web address on its own becomes a link card (title, site and preview picture).
      const url = pastedUrl(text) ?? (images.length === 0 ? pastedUrl(dt.getData("text/uri-list")?.split("\n")[0] ?? "") : null);
      if (url) this.hooks.pasteLink(url, at);
      else this.pasteText(text, at);
      return;
    }
    const files = [...(dt.files ?? [])];
    const fonts = files.filter(looksLikeFont);
    if (fonts.length > 0) {
      this.hooks.addFontFiles(fonts);
      return;
    }
    if (files.length > 0) this.hooks.toast("Only Excalidraw files, PDF pages, pictures (PNG, JPEG, GIF, WebP, BMP, SVG), text and font files can be pasted or dropped.", 4000);
  }

  /** Items copied inside Whitey: same place when it is in view, else the middle of the view. */
  private pasteItems(clipItems: Item[], at: Vec | null): void {
    const ed = this.editor;
    let items = withNewIds(clipItems);
    const b = itemsBBox(items);
    const vis = visibleWorldRect(ed.view, ed.viewportW, ed.viewportH);
    const target = at ?? (bboxIntersects(b, vis) ? null : this.viewCenter());
    if (target) items = translateAll(items, target.x - (b.minX + b.maxX) / 2, target.y - (b.minY + b.maxY) / 2);
    this.commitPaste(items, "Paste");
  }

  private async pasteImages(files: File[], at: Vec | null, board = this.hooks.board()): Promise<void> {
    const ed = this.editor;
    // The chooser, clipboard and decoder can each outlive a tab switch.
    const cancelled = () => ed.readOnly || this.hooks.blocked() || this.hooks.board() !== board;
    const stopped = () => this.hooks.toast("Picture skipped. Return to the board and try again.", 4000);
    if (cancelled()) return stopped();
    const added: ImageItem[] = [];
    let failed = 0;
    let message = "";
    for (const f of files.slice(0, 20)) {
      try {
        const a = await this.assets.add(f);
        if (cancelled()) return stopped();
        // Natural on-screen size (a screenshot looks like the screen it came from),
        // but never bigger than most of the window.
        const dpr = window.devicePixelRatio || 1;
        let cssW = a.shown?.width ?? a.width / dpr;
        let cssH = a.shown?.height ?? a.height / dpr;
        const fit = Math.min(1, (ed.viewportW * 0.7) / cssW, (ed.viewportH * 0.7) / cssH);
        cssW *= fit;
        cssH *= fit;
        const w = Math.max(4, cssW / ed.view.zoom);
        const h = Math.max(4, cssH / ed.view.zoom);
        const c = at ?? this.viewCenter();
        const shift = (added.length * STEP_PX) / ed.view.zoom;
        added.push({ id: newId("i"), type: "image", x: c.x - w / 2 + shift, y: c.y - h / 2 + shift, w, h, src: a.name });
      } catch (err) {
        if (cancelled()) return stopped();
        failed++;
        message = err instanceof AssetError ? err.message : `The picture could not be saved (${String(err)}).`;
        console.error("paste picture failed", err);
      }
    }
    if (added.length) this.commitPaste(added, added.length > 1 ? "Add pictures" : "Add picture");
    if (failed) this.hooks.toast(added.length ? `${failed} picture(s) could not be added. ${message}` : message, 5000);
  }

  private pasteText(text: string, at: Vec | null): void {
    const ed = this.editor;
    const z = ed.view.zoom;
    const fontSize = TEXT_SCREEN_PX / z;
    const maxW = Math.min(560, ed.viewportW * 0.6) / z;
    const font = this.hooks.newTextFont();
    const { w, h } = this.renderer.measureText(text, fontSize, maxW, font);
    const c = at ?? this.viewCenter();
    const item: TextItem = {
      id: newId("t"),
      type: "text",
      x: c.x - w / 2,
      y: c.y - h / 2,
      w,
      h,
      text,
      color: PEN_COLORS[0].value,
      fontSize,
      ...font,
    };
    this.commitPaste([this.renderer.fitText(item)], "Paste text");
  }

  private commitPaste(items: Item[], label: string): void {
    const ed = this.editor;
    if (ed.readOnly || items.length === 0) return;
    const d = pasteOffset(items, ed.items, STEP_PX / ed.view.zoom);
    const placed = translateAll(items, d, d).map(it =>
      it.type === "image" || it.type === "pose" || it.type === "text" ? captureInPanel(ed.interactionItems, it, { x: it.x + it.w/2, y: it.y + it.h/2 }) : it);
    if (ed.tool !== "lasso") {
      ed.setTool("lasso");
      this.hooks.onToolChanged();
    }
    const selection = reconcileMap(placed).filter(i => !isHidden(i)).map(i => i.id);
    ed.commit([...ed.items, ...placed], label, selection);
    ed.revealItems(selection);
  }

  private viewCenter(): Vec {
    const ed = this.editor;
    return screenToWorld(ed.view, ed.viewportW / 2, ed.viewportH / 2);
  }
}

const isPicture = (f: File) => f.type.startsWith("image/") || isSvg(f);

function imageFiles(dt: DataTransfer): File[] {
  const out: File[] = [];
  for (const item of dt.items ? [...dt.items] : []) {
    const f = item.kind === "file" ? item.getAsFile() : null;
    if (f && isPicture(f)) out.push(f);
  }
  if (out.length === 0) {
    for (const f of dt.files ? [...dt.files] : []) if (isPicture(f)) out.push(f);
  }
  return out;
}
