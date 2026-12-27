import { FontError, type FontStore } from "../editor/fonts";
import { HAND_FONT } from "../model/sketch";
import { fontStack, type FontEntry } from "../model/fonts";
import {
  CHAR_SETS, EM, GUIDES, MAX_VERSIONS, THICK, charName, cleanHandwriting, glyphOf, oneChar, packHandwriting,
  type HandStroke, type HandVersion, type Handwriting,
} from "../model/handwriting";
import { CHALK } from "../model/night";
import { DEFAULT_INK } from "../model/palettes";
import { Steadier, type SteadyPoint } from "../model/steady";
import { handwritingDraft } from "../platform/handwriting-draft";
import { handLines, paintHandLine } from "../render/handwriting";
import { ICONS } from "./icons";
import { theme } from "./theme";
import type { WhiteyUI } from "./ui";
import "./handwriting.css";

/** The part of a font size the pad shows, from its top down to its bottom edge. */
const PAD = { top: -880, height: 1260 };
/** Steady lines for a mouse or a finger, whose shake would show in every word. A pen writes as it is. */
const STEADY = 6;
const SAMPLE = "The quick brown fox jumps over the lazy dog";

const clamp = (v: number, most: number) => Math.min(most, Math.max(0, v));

function surface(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.round(canvas.clientWidth * ratio);
  canvas.height = Math.round(canvas.clientHeight * ratio);
  const ctx = canvas.getContext("2d")!;
  ctx.scale(ratio, ratio);
  return ctx;
}

/** The writing window. Resolves with the saved font, or null when it was closed; the letters are kept for next time. */
export function makeHandwriting(ui: WhiteyUI, fonts: FontStore, file = ""): Promise<FontEntry | null> {
  return new Promise((resolve) => {
    const draft = cleanHandwriting(handwritingDraft.load(file));
    const start: Handwriting = (draft?.chars.size ? draft : fonts.handOf({ font: file })) ?? { name: "", thick: THICK.usual, chars: new Map() };
    let saved: FontEntry | null = null;
    ui.openDialog((root, close) => {
      root.classList.add("handwriting");
      root.innerHTML = `
        <header>
          <h2>${ICONS.handwriting}<span>${file ? "Edit your handwriting" : "Make a handwriting font"}</span></h2>
          <button type="button" class="pref-icon-btn hw-close" aria-label="Close">${ICONS.close}</button>
        </header>
        <div class="hw-sets" role="tablist" aria-label="Characters to write"></div>
        <div class="hw-chars"></div>
        <div class="hw-write">
          <div class="hw-paper">
            <canvas class="hw-pad" role="img"></canvas>
            <div class="hw-done" hidden><p></p><div></div></div>
          </div>
          <div class="hw-side">
            <div class="hw-now"><strong></strong><span></span></div>
            <div class="hw-versions" role="group" aria-label="Versions"></div>
            <div class="hw-tools">
              <button type="button" class="secondary hw-undo" aria-label="Undo stroke">${ICONS.undo}</button>
              <button type="button" class="secondary hw-clear" aria-label="Clear">${ICONS.trash}</button>
              <button type="button" class="primary hw-next"></button>
            </div>
          </div>
        </div>
        <canvas class="hw-sample" role="img" aria-label="How it looks"></canvas>
        <div class="hw-look">
          <input class="hw-try" type="text" maxlength="60" aria-label="Words to try" autocomplete="off" spellcheck="false">
          <label>Thin<input class="hw-thick" type="range" min="${THICK.min}" max="${THICK.max}" step="4" aria-label="Pen thickness">Thick</label>
        </div>
        <div class="actions">
          <button type="button" class="secondary left hw-restart">Start over</button>
          <input class="hw-name" type="text" maxlength="60" placeholder="Name it, like My handwriting" aria-label="Font name" autocomplete="off" spellcheck="false">
          <button type="button" class="primary hw-save">Save font</button>
        </div>`;
      const find = <T extends HTMLElement = HTMLButtonElement>(s: string) => root.querySelector<T>(s)!;
      const pad = find<HTMLCanvasElement>(".hw-pad"), sample = find<HTMLCanvasElement>(".hw-sample");
      const name = find<HTMLInputElement>(".hw-name"), words = find<HTMLInputElement>(".hw-try"), thick = find<HTMLInputElement>(".hw-thick");
      const next = find(".hw-next"), done = find<HTMLElement>(".hw-done"), restart = find(".hw-restart");

      const chars = new Map(start.chars);
      let set = 0, char = CHAR_SETS[0].chars[0], slot = 0;
      /** How many versions of each character this round asks for. */
      let goal = 1;
      let warned = false;
      const listed = new Set(CHAR_SETS.flatMap((s) => s.chars));
      /** Characters she added herself come after the last set. */
      const added: string[] = [...chars.keys()].filter((c) => !listed.has(c));
      const inSet = (i: number): string[] => [...CHAR_SETS[i].chars, ...(i === CHAR_SETS.length - 1 ? added : [])];
      const count = (c: string) => chars.get(c)?.length ?? 0;
      const current = (): HandVersion => chars.get(char)?.[slot] ?? [];
      const hand = (): Handwriting => ({ name: name.value.trim(), thick: Number(thick.value), chars });

      let live: { id: number; stroke: { pen: boolean; points: number[] }; steady: Steadier } | null = null;
      /** A resting palm must not write once a pen has been used. */
      let penSeen = false;

      const drawInk = (ctx: CanvasRenderingContext2D, version: HandVersion, width: number, height: number, centered = false) => {
        const k = height / PAD.height;
        ctx.translate(width / 2, -PAD.top * k);
        ctx.scale(k, k);
        ctx.fillStyle = theme.dark ? CHALK : DEFAULT_INK;
        const glyph = glyphOf({ name: "", thick: Number(thick.value), chars: new Map([["x", [version]]]) }, "x");
        if (!glyph) return;
        // The font centers a letter in its own room. On the pad it stays where she wrote it.
        const xs = version.flatMap((s) => s.points.filter((_, i) => i % 3 === 0));
        const drawn = glyph.versions[0].outlines.flatMap((o) => o.map((p) => p[0]));
        const back = centered ? -glyph.advance / 2 : (Math.min(...xs) + Math.max(...xs)) / 2 - (Math.min(...drawn) + Math.max(...drawn)) / 2;
        paintHandLine(ctx, { width: 0, pieces: [{ outlines: glyph.versions[0].outlines, matrix: [1, 0, 0, 1, back, 0] }] }, 0, 0, { fontSize: EM });
      };

      const paintPad = () => {
        const ctx = surface(pad), w = pad.clientWidth, h = pad.clientHeight, k = h / PAD.height;
        ctx.lineWidth = 1;
        for (const [y, strong] of [[GUIDES.top, false], [GUIDES.middle, false], [0, true], [GUIDES.bottom, false]] as const) {
          ctx.strokeStyle = strong ? "#a99fe0" : theme.dark ? "#4b4557" : "#d9d3c6";
          ctx.setLineDash(strong ? [] : [5, 6]);
          const at = Math.round((y - PAD.top) * k) + 0.5;
          ctx.beginPath();
          ctx.moveTo(14, at);
          ctx.lineTo(w - 14, at);
          ctx.stroke();
        }
        const ink = live ? [...current(), { ...live.stroke, points: withInk(live.stroke.points, live.steady.clone().finish()) }] : current();
        if (ink.length) drawInk(ctx, ink, w, h);
      };

      const paintSample = () => {
        const ctx = surface(sample), w = sample.clientWidth, h = sample.clientHeight;
        const text = words.value || SAMPLE;
        const lay = (fontSize: number) => {
          ctx.font = `${fontSize}px ${fontStack(HAND_FONT)}`;
          return handLines(ctx, hand(), { text, fontSize }, [text])[0];
        };
        const fontSize = Math.min(h * 0.72, ((h * 0.72) * (w - 24)) / lay(h * 0.72).width);
        const line = lay(fontSize);
        ctx.fillStyle = theme.dark ? CHALK : DEFAULT_INK;
        paintHandLine(ctx, line, (w - line.width) / 2, h / 2 + fontSize * 0.25, { fontSize });
      };

      const showSets = () => {
        const tabs = CHAR_SETS.map((s, i) => {
          const b = document.createElement("button");
          b.type = "button";
          b.setAttribute("role", "tab");
          b.setAttribute("aria-selected", String(i === set));
          const all = inSet(i);
          b.innerHTML = `<span>${s.name}</span><small>${all.filter(count).length}/${all.length}</small>`;
          b.onclick = () => openSet(i);
          return b;
        });
        find<HTMLElement>(".hw-sets").replaceChildren(...tabs);
        tabs[set].scrollIntoView({ block: "nearest", inline: "nearest" });
      };
      const showChars = () => {
        const box = find<HTMLElement>(".hw-chars");
        const list: HTMLElement[] = inSet(set).map((c) => {
          const b = document.createElement("button");
          b.type = "button";
          b.textContent = c;
          b.dataset.char = c;
          b.classList.toggle("written", count(c) > 0);
          b.setAttribute("aria-label", `${charName(c)}${count(c) ? ", written" : ""}`);
          if (c === char) b.setAttribute("aria-current", "true");
          b.onclick = () => open(c);
          return b;
        });
        if (set === CHAR_SETS.length - 1) {
          const other = document.createElement("input");
          other.className = "hw-other";
          other.placeholder = "Other…";
          other.setAttribute("aria-label", "Type another character to write");
          other.autocomplete = "off";
          other.onchange = () => {
            const c = oneChar(other.value);
            if (!c) {
              if (other.value.trim()) ui.toast("Type one character, then write how it should look.");
              return;
            }
            const home = CHAR_SETS.findIndex((s) => s.chars.includes(c));
            if (home < 0 && !added.includes(c)) added.push(c);
            set = home < 0 ? set : home;
            open(c);
          };
          list.push(other);
        }
        box.replaceChildren(...list);
        box.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest", inline: "center" });
      };
      const showSide = () => {
        find(".hw-now strong").textContent = char;
        find(".hw-now span").textContent = charName(char) === char ? "" : charName(char);
        pad.setAttribute("aria-label", `Write ${charName(char)} here`);
        const versions = chars.get(char) ?? [];
        const shown = Math.min(MAX_VERSIONS, versions.length + 1);
        const thumbs = Array.from({ length: shown }, (_, i) => {
          const b = document.createElement("button");
          b.type = "button";
          b.setAttribute("aria-label", versions[i] ? `Version ${i + 1}` : "Write another version");
          b.setAttribute("aria-pressed", String(i === slot));
          if (versions[i]) b.append(document.createElement("canvas"));
          else b.textContent = "+";
          b.onclick = () => { slot = i; refresh(); };
          return b;
        });
        find<HTMLElement>(".hw-versions").replaceChildren(...thumbs);
        thumbs.forEach((b, i) => {
          const canvas = b.querySelector("canvas");
          if (canvas) drawInk(surface(canvas), versions[i], canvas.clientWidth, canvas.clientHeight, true);
        });
        const empty = !current().length;
        find(".hw-undo").disabled = find(".hw-clear").disabled = empty;
        next.textContent = empty ? "Skip" : "Next";
        restart.hidden = !chars.size;
        find(".hw-save").disabled = !chars.size;
      };
      const refresh = () => {
        done.hidden = true;
        showSets();
        showChars();
        showSide();
        paintPad();
        paintSample();
      };
      const open = (c: string, at = 0) => {
        char = c;
        slot = at;
        refresh();
      };
      const openSet = (i: number) => {
        set = i;
        goal = 1;
        open(inSet(i).find((c) => !count(c)) ?? inSet(i)[0]);
      };

      const keep = () => {
        if (handwritingDraft.save(file, packHandwriting(hand())) || warned) return;
        warned = true;
        ui.toast("Whitey can't keep these letters if this window closes. Tap Save font when you're done.", 6000);
      };
      const write = (version: HandVersion) => {
        const versions = [...(chars.get(char) ?? [])];
        if (version.length) versions[slot] = version;
        else {
          versions.splice(slot, 1);
          slot = versions.length;
        }
        if (versions.length) chars.set(char, versions);
        else chars.delete(char);
        keep();
        refresh();
      };

      const setDone = () => {
        const all = inSet(set), written = all.filter(count);
        const say = written.length === all.length ? `${CHAR_SETS[set].name}: all written!` : `${CHAR_SETS[set].name}: ${written.length} of ${all.length} written. The rest shows in Whitey's own handwritten font.`;
        const fewest = Math.min(...written.map(count));
        const buttons = find<HTMLElement>(".hw-done div");
        const add = (label: string, kind: string, run: () => void) => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = kind;
          b.textContent = label;
          b.onclick = run;
          buttons.append(b);
        };
        buttons.replaceChildren();
        const more = written.length > 0 && fewest < MAX_VERSIONS;
        find(".hw-done p").textContent = more ? `${say} Writing them again makes your text look more natural.` : say;
        if (more) add(fewest === 1 ? "Write them again" : "And once more", "secondary", () => {
          goal = fewest + 1;
          const first = all.find((c) => count(c) < goal)!;
          open(first, count(first));
        });
        if (set < CHAR_SETS.length - 1) add(`Next: ${CHAR_SETS[set + 1].name}`, "primary", () => openSet(set + 1));
        done.hidden = false;
        buttons.querySelector<HTMLElement>(".primary, .secondary")?.focus();
      };
      next.onclick = () => {
        const all = inSet(set);
        const following = all.slice(all.indexOf(char) + 1).find((c) => count(c) < goal);
        if (following === undefined) setDone();
        else open(following, count(following));
      };
      find(".hw-undo").onclick = () => write(current().slice(0, -1));
      find(".hw-clear").onclick = () => write([]);

      /** The pen on the pad, in screen pixels from its left top corner. Past the edge it stays on the edge, where it can be seen. */
      const at = (e: PointerEvent, r = pad.getBoundingClientRect()): [number, number, number, number] =>
        [clamp(e.clientX - r.left, r.width), clamp(e.clientY - r.top, r.height), e.pointerType === "pen" && e.pressure > 0 ? e.pressure : 0.5, e.timeStamp];
      /** A stroke's points with new ones in font units, without those too close together to matter. */
      const withInk = (points: readonly number[], ink: readonly SteadyPoint[]): number[] => {
        const out = [...points], k = PAD.height / pad.clientHeight;
        for (const s of ink) {
          const p = [(s.x - pad.clientWidth / 2) * k, s.y * k + PAD.top, s.p], n = out.length;
          if (!n || Math.hypot(p[0] - out[n - 3], p[1] - out[n - 2]) >= 10) out.push(...p);
        }
        return out;
      };
      pad.onpointerdown = (e) => {
        if (e.pointerType === "pen") penSeen = true;
        if (live || e.button !== 0 || (penSeen && e.pointerType === "touch")) return;
        e.preventDefault();
        pad.setPointerCapture(e.pointerId);
        const pen = e.pointerType === "pen", [x, y, p, t] = at(e);
        live = { id: e.pointerId, stroke: { pen, points: withInk([], [{ x, y, p }]) }, steady: new Steadier(pen ? 0 : STEADY, x, y, p, t) };
        paintPad();
      };
      pad.onpointermove = (e) => {
        if (live?.id !== e.pointerId) return;
        const r = pad.getBoundingClientRect();
        const samples = e.getCoalescedEvents?.() ?? [];
        for (const ce of samples.length ? samples : [e]) live.stroke.points = withInk(live.stroke.points, live.steady.push(...at(ce, r)));
        paintPad();
      };
      pad.onpointerup = pad.onpointercancel = (e) => {
        if (live?.id !== e.pointerId) return;
        const stroke: HandStroke = { ...live.stroke, points: withInk(live.stroke.points, live.steady.finish()) };
        live = null;
        write([...current(), stroke]);
      };
      root.addEventListener("keydown", (e) => {
        if (e.target instanceof HTMLInputElement || !(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "z") return;
        e.preventDefault();
        if (current().length) write(current().slice(0, -1));
      });

      name.value = start.name;
      words.value = SAMPLE;
      thick.value = String(start.thick);
      words.oninput = paintSample;
      thick.oninput = () => { showSide(); paintPad(); paintSample(); };
      thick.onchange = name.onchange = keep;
      // A swipe that starts on the slider scrolls the window, so it puts the thickness back.
      let was = thick.value;
      thick.onpointerdown = () => { was = thick.value; };
      thick.onpointercancel = () => { thick.value = was; thick.oninput!(new Event("input")); keep(); };
      let sure = false;
      restart.onclick = () => {
        if (!sure) {
          sure = true;
          restart.textContent = "Erase every letter?";
          setTimeout(() => { sure = false; restart.textContent = "Start over"; }, 4000);
          return;
        }
        chars.clear();
        handwritingDraft.clear(file);
        openSet(0);
      };
      find(".hw-close").onclick = close;
      const save = find(".hw-save");
      save.onclick = async () => {
        save.disabled = true;
        try {
          saved = await fonts.saveHand(hand(), file || undefined);
          handwritingDraft.clear(file);
          close();
        } catch (err) {
          save.disabled = false;
          ui.toast(err instanceof FontError ? err.message : `The font could not be saved: ${String(err)}`, 6000);
        }
      };

      const resized = new ResizeObserver(() => { paintPad(); paintSample(); });
      const gone = () => {
        if (root.isConnected && ui.dialog.open) return;
        ui.dialog.removeEventListener("close", gone);
        resized.disconnect();
        if (!saved && handwritingDraft.load(file)) ui.toast("Your letters are kept. Open this again to go on.", 4000);
        resolve(saved);
      };
      ui.dialog.addEventListener("close", gone);
      // Sizes are known once the window shows.
      requestAnimationFrame(() => {
        openSet(0);
        resized.observe(pad);
        resized.observe(sample);
        void fonts.load(HAND_FONT).then(() => root.isConnected && paintSample());
      });
    });
  });
}
