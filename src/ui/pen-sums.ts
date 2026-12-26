import type { Editor } from "../editor/editor";
import { itemsBBox } from "../model/geometry";
import type { Handwriting } from "../model/handwriting";
import { insidePanel, isPanel } from "../model/masks";
import { newId } from "../model/ids";
import { corrected, pathOf, plainSum, showSum, sumInk, textOf, workOut } from "../model/pen-sums";
import { madeSigns, readLine, shapeOf, unpackSamples, type ReadSign, type Sample } from "../model/sum-match";
import type { StrokeItem, TextItem } from "../model/types";
import { sumSamples } from "../platform/sum-samples";
import type { Renderer } from "../render/renderer";
import type { FontStore } from "../editor/fonts";
import { ICONS } from "./icons";
import { previewInk } from "./ink-text";
import { placeCard } from "./pen-cells";
import type { WhiteyUI } from "./ui";

/** Read this long after the last pen stroke, so the sum is finished. */
const PAUSE_MS = 900;
/** The signs of a handwriting font that a sum can have. */
const FROM_FONT: Record<string, string> = { "+": "+", "-": "-", "×": "×", "/": "/", "=": "=", "(": "(", ")": ")" };
for (const d of "0123456789") FROM_FONT[d] = d;

interface Sum { ink: StrokeItem[]; signs: ReadSign[]; text: string }

/** Sums written with the pen: when one ends in "=", an offer to put the answer beside it. */
export class PenSums {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private card: HTMLElement | null = null;
  /** The sum's last stroke, until it is answered or something else happens. */
  private last = "";
  private samples: Promise<Sample[]> | null = null;
  private own: Sample[] = sumSamples.load();
  private readonly fromFonts = new WeakMap<Handwriting, Sample[]>();

  constructor(private readonly ui: WhiteyUI, private readonly ed: Editor, private readonly fonts: () => FontStore, private readonly renderer: Renderer) {
    ed.onChange((kinds) => {
      if (kinds.has("load")) this.stop();
      else if (["items", "view", "tool", "selection", "access", "editing"].some((k) => kinds.has(k as never))) this.later();
    });
    window.addEventListener("pointerdown", (e) => {
      if (this.last && !this.card?.contains(e.target as Node)) this.later();
    }, { capture: true });
    window.addEventListener("resize", () => this.later());
  }

  /** A pen stroke was finished. */
  drew(id: string): void {
    this.last = sumInk(this.ed.interactionItems) ? id : "";
    if (this.last) void this.load(); // Ready by the time the pause is over.
    this.later();
  }

  private stop(): void {
    this.last = "";
    this.later();
  }

  private later(): void {
    this.card?.remove();
    this.card = null;
    if (this.timer) clearTimeout(this.timer);
    this.timer = this.last ? setTimeout(() => void this.look(), PAUSE_MS) : null;
  }

  /** Whitey's samples of other people's writing. */
  private load(): Promise<Sample[]> {
    this.samples ??= import("../assets/sums/samples.json").then((file) => [...unpackSamples(file.default), ...madeSigns()]);
    this.samples.catch(() => { this.samples = null; });
    return this.samples;
  }

  /** How she writes, from her handwriting fonts. */
  private written(): Sample[] {
    const fonts = this.fonts();
    return fonts.library.filter((f) => f.hand).flatMap((f) => {
      const hand = fonts.handOf({ font: f.file });
      if (!hand) return [];
      let list = this.fromFonts.get(hand);
      if (!list) {
        list = Object.entries(FROM_FONT).flatMap(([ch, sign]) => (hand.chars.get(ch) ?? []).map((version) =>
          ({ sign, own: true as const, shape: shapeOf(version.map((s) => s.points.filter((_v, i) => i % 3 !== 2))) })));
        this.fromFonts.set(hand, list);
      }
      return list;
    });
  }

  private async look(): Promise<void> {
    this.timer = null;
    const ed = this.ed, items = ed.items;
    if (ed.tool !== "pen" || items.at(-1)?.id !== this.last) return this.stop();
    if (ed.live.stroke || ed.inTransient || this.ui.dialog.open || document.querySelector(".ink-suggestion")) return this.later();
    if (ed.readOnly || ed.presenting) return;
    const ink = sumInk(ed.interactionItems);
    if (!ink) return this.stop();
    let samples: Sample[];
    try {
      samples = await this.load();
    } catch (err) {
      console.warn("sums can't be read", err);
      return;
    }
    if (this.timer || ed.items !== items || ed.tool !== "pen" || ed.live.stroke || this.ui.dialog.open) return;
    const signs = readLine(ink.map(pathOf), [...this.own, ...this.written(), ...samples], 1 / ed.view.zoom);
    const text = signs && textOf(signs);
    if (!text || !workOut(text)) return;
    this.offer({ ink, signs, text });
  }

  private offer(sum: Sum): void {
    const answer = workOut(sum.text)!;
    const card = document.createElement("div");
    card.className = "ink-suggestion pen-sum";
    card.setAttribute("role", "group");
    card.setAttribute("aria-label", "Answer");
    const button = (label: string, run: () => void, icon = "") => {
      const b = document.createElement("button");
      b.type = "button";
      b.innerHTML = icon;
      b.append(label);
      b.onclick = run;
      card.append(b);
      return b;
    };
    const change = () => {
      this.stop();
      this.review(sum);
    };
    if (answer.error) button(`${showSum(sum.text)}: ${answer.text}`, change);
    else button(`${showSum(sum.text)} = ${answer.text}`, () => this.put(sum, sum.text), ICONS.check).title = "Put the answer on the board";
    button("Change", change);
    button("Not now", () => this.stop());
    document.getElementById("app")!.append(card);
    this.card = card;
    placeCard(card, this.ui, this.ed.view, itemsBBox(sum.ink), itemsBBox(sum.ink));
  }

  /** Check what was read, and correct it. */
  private review(sum: Sum): void {
    this.ui.openDialog((root, close) => {
      root.classList.add("writing");
      root.innerHTML = `
        <h2>${ICONS.inkText} Check the sum</h2>
        <p>Fix anything Whitey read wrong. It remembers how you write, on this device only.</p>
        <div class="writing-lines"><div class="writing-line"></div></div>
        <div class="writing-status" role="status"></div>
        <div class="actions">
          <button class="secondary">Cancel</button>
          <button class="primary">Add answer</button>
        </div>`;
      const field = document.createElement("input");
      field.type = "text";
      field.autocomplete = "off";
      field.spellcheck = false;
      field.setAttribute("aria-label", "Sum");
      field.value = showSum(sum.text);
      const entry = document.createElement("div");
      const label = document.createElement("small");
      label.textContent = "* or x is ×, and / is ÷";
      entry.append(label, field);
      root.querySelector(".writing-line")!.append(previewInk({ strokes: sum.ink, bbox: itemsBBox(sum.ink) } as Parameters<typeof previewInk>[0], this.renderer), entry);
      const status = root.querySelector<HTMLElement>(".writing-status")!;
      const apply = root.querySelector<HTMLButtonElement>(".primary")!;
      field.oninput = () => {
        const answer = workOut(field.value);
        status.textContent = !answer ? "This isn't a sum yet." : answer.error ? answer.text : `= ${answer.text}`;
        apply.disabled = !answer || !!answer.error;
      };
      field.oninput(new Event("input") as InputEvent);
      field.onkeydown = (e) => {
        if (e.key !== "Enter" || apply.disabled) return;
        e.preventDefault();
        apply.click();
      };
      root.querySelector<HTMLButtonElement>(".secondary")!.onclick = close;
      apply.onclick = () => {
        close();
        this.put(sum, field.value);
      };
      queueMicrotask(() => field.focus());
    });
  }

  private put(sum: Sum, text: string): void {
    const ed = this.ed, answer = workOut(text);
    this.stop();
    if (!answer || answer.error || ed.readOnly || ed.presenting || ed.inTransient) return;
    if (!sum.ink.every((s) => ed.items.includes(s))) {
      this.ui.toast("Your board changed. Try again.", 3000);
      return;
    }
    const paths = sum.ink.map(pathOf);
    this.own = sumSamples.add(this.own, corrected(sum.signs, plainSum(text))
      .filter((c) => c.sign !== "." && c.sign !== "÷")
      .map((c) => ({ sign: c.sign, own: true as const, shape: shapeOf(c.strokes.map((i) => paths[i])) })));
    const item = this.answer(sum, answer.text);
    ed.commit([...ed.items, item], "Answer");
  }

  /** The answer as text beside the "=", as tall as her numbers. */
  private answer(sum: Sum, text: string): TextItem {
    const digits = sum.signs.filter((s) => /\d/.test(s.sign)).map((s) => itemsBBox(s.strokes.map((i) => sum.ink[i])));
    const mid = (list: number[]) => list.sort((a, b) => a - b)[list.length >> 1];
    const tall = mid(digits.map((b) => b.maxY - b.minY)), bottom = mid(digits.map((b) => b.maxY));
    const equals = itemsBBox(sum.signs.at(-1)!.strokes.map((i) => sum.ink[i]));
    const fonts = this.fonts();
    const mine = fonts.library.find((f) => f.hand && fonts.handOf({ font: f.file })?.chars.has("0"));
    const look = fonts.textFont(mine?.file ?? "caveat");
    // Lay it out once at 100 to see where its numbers come.
    const at100 = this.renderer.digitBox(text, look);
    const fontSize = (tall / (at100.bottom - at100.top)) * 100;
    const size = this.renderer.measureText(text, fontSize, Infinity, look);
    const ink = sum.ink[0];
    const at = (x: number, y: number): TextItem => ({
      id: newId("t"), type: "text", text, fontSize, ...size, ...look, color: ink.color, x, y,
      ...(ink.frameId ? { frameId: ink.frameId } : {}),
    });
    const beside = at(equals.maxX + 0.35 * tall, bottom - (at100.bottom / 100) * fontSize);
    const panel = this.ed.items.find((i) => i.id === ink.panelId);
    if (!isPanel(panel)) return beside;
    // A panel cuts off what sticks out. Then the answer goes under the "=", or stands over the edge in full.
    const all = itemsBBox(sum.ink), under = at(equals.maxX - size.w, all.maxY + 0.4 * tall - (at100.top / 100) * fontSize);
    const fits = (t: TextItem) => [t.x, t.x + t.w].every((x) => [t.y, t.y + t.h].every((y) => insidePanel(panel, { x, y })));
    const inside = [beside, under].find(fits);
    return inside ? { ...inside, panelId: panel.id } : beside;
  }
}
