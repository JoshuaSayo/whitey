import { screenToWorld, worldToScreen } from "../editor/camera";
import { carryLook } from "../model/hand-look";
import { BUILTIN_FONTS, CLASSIC } from "../model/fonts";
import { bboxIntersects, inflate, itemBBox } from "../model/geometry";
import { newId } from "../model/ids";
import {
  hasTail,
  inkFor,
  lettered,
  lettering,
  linkBalloons,
  margin,
  pointAt,
  styles,
  soundStyle,
  soundLooks,
  soundFor,
  type SoundLook,
  tailTip,
  wordRoom,
  type Balloon,
  type Cue,
} from "../model/lettering";
import type { BalloonSource, DrawnBalloon } from "../model/drawn-balloon";
import { normalizeHex } from "../model/palettes";
import { captureInPanel, insidePanel, isPanel, panelBox } from "../model/masks";
import { isHidden, type LetterKind, type TextItem, type Vec } from "../model/types";
import { previewCanvas } from "./preview";
import { ICONS } from "./icons";
import type { StudioDeps } from "./export";
import type { ScriptDraft } from "../platform/comics";

export function fontMenu(d: StudioDeps, select: HTMLSelectElement, value?: string, missing = "Missing font") {
  for (const f of BUILTIN_FONTS) select.add(new Option(f.name, f.id));
  for (const f of d.fonts?.library ?? []) select.add(new Option(f.name, f.file));
  if (value && !Array.from(select.options).some((o) => o.value === value)) select.add(new Option(missing, value));
  select.value = value ?? CLASSIC;
}

export function destination(d: StudioDeps, at?: Vec) {
  const ed = d.editor,
    selected = ed.selectedItems();
  const parent = selected.find(isPanel) ?? ed.items.find((i) => i.id === selected[0]?.panelId);
  if (!at && isPanel(parent) && !parent.locked && !isHidden(parent)) {
    const { x, y, w, h } = panelBox(parent);
    const pts = parent.panel.outline;
    if (pts) {
      const u = pts.reduce((n, v) => n + v.x, 0) / pts.length,
        v = pts.reduce((n, v) => n + v.y, 0) / pts.length;
      return { x: parent.x1 + u * (parent.x2 - parent.x1), y: parent.y1 + v * (parent.y2 - parent.y1) };
    }
    return { x: x + w / 2, y: y + h / 2 };
  }
  return at ?? screenToWorld(ed.view, ed.viewportW / 2, ed.viewportH / 2);
}
function makeLetter(d: StudioDeps, kind: LetterKind, at: Vec, body: string, actor?: ScriptDraft["actors"][number]): Balloon {
  const effect = kind === "effect";
  const sound = soundFor(body),
    look = soundLooks[sound];
  const face = actor
    ? (d.fonts?.textFont(actor.font) ?? (actor.font === CLASSIC ? {} : { font: actor.font }))
    : effect
      ? { font: "caveat" }
      : d.fonts?.newTextFont();
  const inPanel = d.editor.interactionItems.some((i) => isPanel(i) && insidePanel(i, at));
  const size = (effect ? 60 : 24) / (inPanel ? 1 : d.editor.view.zoom);
  return captureInPanel(
    d.editor.interactionItems,
    {
      type: "text",
      id: newId("t"),
      text: body,
      letter: effect ? soundStyle(sound) : lettering(kind),
      rot: effect ? (look.tilt * Math.PI) / 180 : undefined,
      align: "center",
      bold: effect && sound === "slash" ? true : undefined,
      // A character's color is meant for light paper.
      color: effect ? (actor?.color ?? look.color) : inkFor(kind) === inkFor("speech") ? (actor?.color ?? inkFor(kind)) : inkFor(kind),
      ...face,
      fontSize: size,
      x: at.x,
      y: at.y,
      w: 12 * size,
      h: 4 * size,
    },
    at,
  );
}
function fit(d: StudioDeps, t: Balloon, at: Vec, limit: number) {
  const stretch = t.letter.kind === "effect" ? t.letter.stretch / 100 : 1;
  const text = t.text || "…";
  const room = wordRoom(t.letter);
  if (t.letter.own) {
    // Her drawing keeps its size and form, and grows as a whole when the words need more room.
    let w = Math.max(t.fontSize * 3, (limit + 2 * margin(t)) / room.w);
    let grown = d.renderer.fitText({ ...t, text, w }) as Balloon;
    for (let i = 0; i < 60 && grown.h > grown.w * t.letter.own.tall * 1.001; i++) {
      w *= 1.05;
      grown = d.renderer.fitText({ ...t, text, w }) as Balloon;
    }
    return { ...grown, text: t.text, x: at.x - grown.w / 2, y: at.y - grown.h / 2 };
  }
  let measure = d.renderer.measureText(text, t.fontSize, limit, t);
  // Two halves need two lines, but a word is never split for it: one short word stays in one round.
  if (t.letter.kind === "double" && measure.h < 2 * t.fontSize) {
    const longest = Math.max(...text.split(/\s+/).map((word) => d.renderer.measureText(word || " ", t.fontSize, limit, t).w));
    measure = d.renderer.measureText(text, t.fontSize, Math.max(longest * 1.01, measure.w * 0.7), t);
  }
  const w = Math.max(t.fontSize * 3, (measure.w * stretch + 2 * margin(t)) / room.w);
  const fitted = d.renderer.fitText({ ...t, w }) as Balloon;
  return { ...fitted, x: at.x - w / 2, y: at.y - fitted.h / 2 };
}
/** A tap should keep the last line readable. Explicit drops always keep their coordinates. */
function freeSpot(d: StudioDeps, t: Balloon): Balloon {
  const ed = d.editor;
  const panel = ed.items.find((i) => i.id === t.panelId);
  const other = ed.items.filter((i) => lettered(i) && !isHidden(i) && i.panelId === t.panelId);
  if (!other.length) return t;
  const bounds = other.map((i) => inflate(itemBBox(i), 0.32 * t.fontSize));
  const free = (at: Balloon) => !bounds.some((b) => bboxIntersects(b, itemBBox(at)));
  if (free(t)) return t;
  // Search below, then above, within the same mask. Do not move a cue to another panel.
  const step = Math.max(t.fontSize, 0.35 * t.h);
  for (let row = 1; row <= 16; row++)
    for (const sign of [1, -1])
      for (const dx of [0, -1, 1]) {
        const next = { ...t, x: t.x + dx * t.w * 0.55, y: t.y + row * step * sign };
        if (isPanel(panel)) {
          if (
            ![0.1, 0.9].every((u) =>
              [0.1, 0.9].every((v) => insidePanel(panel, { x: next.x + next.w * u, y: next.y + next.h * v })),
            )
          )
            continue;
        }
        if (free(next)) return next;
      }
  return t;
}
function insert(d: StudioDeps, t: Balloon, reveal = true) {
  const ed = d.editor;
  ed.setTool("lasso");
  ed.lassoFilter = "all";
  ed.commit([...ed.items, t], styles[t.letter.kind], [t.id]);
  if (reveal) ed.revealItems([t.id]);
}

export function placeCue(d: StudioDeps, cue: Cue, actor?: ScriptDraft["actors"][number], at?: Vec) {
  const p = destination(d, at);
  const t = makeLetter(d, cue.kind, p, cue.text, actor);
  const placed = fit(d, { ...t, letter: { ...t.letter, cue: cue.id } }, p, t.fontSize * 10);
  insert(d, at ? placed : freeSpot(d, placed), !at);
}

/** A balloon around `drawn`, in the place, size and colors of what it was made from. */
function ownLetter(d: StudioDeps, { own, box }: DrawnBalloon, source?: BalloonSource): Balloon {
  const at = { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 }, w = box.maxX - box.minX;
  const t = makeLetter(d, "own", at, "");
  const letter = { ...t.letter, own }, wide = w * wordRoom(letter).w;
  // Letters that suit the drawing, whatever the zoom it was made at.
  const fontSize = Math.max(wide / 20, Math.min(wide / 4, t.fontSize));
  const placed = { ...t, letter, fontSize, x: box.minX, y: box.minY, w, h: box.maxY - box.minY };
  if (!source) return placed;
  const { id, groupId, panelId } = source;
  return {
    ...placed, id, groupId, panelId,
    ...(source.type === "shape" ? { rot: source.rot, link: source.link } : {}),
    text: (source.type === "shape" && source.label) || "",
    letter: {
      ...letter,
      edge: normalizeHex(source.color) ?? letter.edge,
      paper: (source.type === "shape" && normalizeHex(source.paint)) || letter.paper,
      border: Math.min(30, (source.width / fontSize) * 100),
    },
  };
}

/** `drawn` starts a balloon in a form of her own. A `source` on the board is replaced by it. */
export function editLetter(d: StudioDeps, kind: LetterKind, original?: TextItem, drawn?: DrawnBalloon, replaces?: BalloonSource) {
  const { editor: ed, ui } = d;
  if (ed.readOnly || original?.locked) return;
  const start = original ?? (drawn && ownLetter(d, drawn, replaces));
  const p = start ? { x: start.x + start.w / 2, y: start.y + start.h / 2 } : destination(d);
  const seed = makeLetter(d, kind, p, "");
  let t: Balloon = start
    ? { ...start, letter: start.letter ?? seed.letter, align: start.letter ? start.align : "center" }
    : seed;
  const own = t.letter.own;
  const source = ed.items;
  ui.openDialog((root, close) => {
    root.classList.add("art-dialog", "letter-dialog");
    root.innerHTML = `<header><h2>${ICONS.dialogue} ${original ? "Edit lettering" : "New lettering"}</h2><button aria-label="Cancel lettering">${ICONS.close}</button></header>
   <div class="letter-grid"><div class="letter-left">
   <div class="art-stage"></div><small class="tip"></small>
   <label>Words<textarea rows="3" maxlength="4096" aria-label="Words"></textarea></label>
   <div class="sound-looks" role="group" aria-label="Sound styles">
      <button type="button" data-look="wind">Breeze</button>
      <button type="button" data-look="pulse">Heartbeat</button>
      <button type="button" data-look="slash">Strike</button>
    </div>
    <label class="join">Connect tail to<select aria-label="Connect tail to"></select></label>
   </div><div class="letter-options">
   <label>Style<select aria-label="Lettering style" class="kind"></select></label>
   <div class="pair"><label>Font<select aria-label="Lettering font" class="face"></select></label><label>Size<input aria-label="Lettering size" class="size" type="number" step="any" min="2" max="3000"></label></div>
   <div class="letter-colors"><label>Ink<input aria-label="Ink color" type="color" class="ink"></label><label><span>Paper</span><input aria-label="Paper color" type="color" class="paper"></label><label>Outline<input aria-label="Outline color" type="color" class="edge"></label><label>Shadow<input aria-label="Shadow color" type="color" class="shadow"></label></div>
   <div class="pair"><label>Padding<input type="range" min="0" max="80" class="padding"></label><label>Outline<input type="range" min="0" max="30" class="border"></label></div>
   <div class="pair"><label>Shadow offset<input type="range" min="0" max="30" class="offset"></label><label>Opacity<input type="range" min="0" max="100" class="opacity"></label></div>
   <div class="pair"><label>Wrap width<input aria-label="Wrap width" type="range" min="3" max="30" class="wrap" value="10"></label><label>Tilt<input aria-label="Tilt" type="range" min="-180" max="180" class="tilt"></label></div>
   <div class="fx"><div class="pair"><label>Curve<input type="range" min="-60" max="60" class="curve"></label><label>Stretch<input type="range" min="50" max="200" class="stretch"></label></div>
   <div class="pair"><label>Motion<select aria-label="Motion" class="rays"><option value="none">None</option><option value="wind">Wind trails</option><option value="pulse">Pulse</option><option value="slash">Ink slashes</option><option value="burst">Burst</option><option value="speed">Speed lines</option></select></label>
   <label class="art-include"><input type="checkbox" class="gradient">Gradient</label></div></div>
   </div></div>
   <footer><button class="secondary plain">Plain text</button><button class="primary">${original || replaces ? "Apply lettering" : "Place on board"}</button></footer>`;
    const find = <T extends HTMLElement = HTMLInputElement>(q: string) => root.querySelector<T>(q)!;
    const input = (name: string) => find("." + name);
    const words = find<HTMLTextAreaElement>("textarea"),
      select = find<HTMLSelectElement>(".kind"),
      face = find<HTMLSelectElement>(".face"),
      join = find<HTMLSelectElement>(".join select");
    const stage = find<HTMLElement>(".art-stage"),
      save = find<HTMLButtonElement>(".primary");
    for (const [id, label] of Object.entries(styles)) if (id !== "own" || own) select.add(new Option(label, id));
    // A font that isn't in her list, such as an earlier version of her handwriting, keeps its name.
    const { font: hadFont, fontName: hadName } = t;
    fontMenu(d, face, hadFont, hadFont && d.fonts ? d.fonts.nameOf(hadFont, hadName) + (d.fonts.handOf(t) ? " (as it was)" : "") : undefined);
    join.add(new Option("Free tail", ""));
    for (const i of source)
      if (lettered(i) && i.letter.kind !== "effect" && i.id !== t.id && !isHidden(i) && i.panelId === t.panelId)
        join.add(new Option(i.text.slice(0, 45), i.id));
    select.value = t.letter.kind;
    words.value = t.text;
    input("size").value = String(+t.fontSize.toFixed(2));
    input("tilt").value = String(((t.rot ?? 0) * 180) / Math.PI);
    input("ink").value = t.color;
    if (start) {
      const ems = (t.w * wordRoom(t.letter).w - margin(t) * 2) / t.fontSize / (t.letter.kind === "effect" ? t.letter.stretch / 100 : 1);
      // A drawn balloon is as wide as she drew it, not only as wide as its words.
      if (own) input("wrap").step = "any";
      input("wrap").value = String(own ? ems : Math.ceil(ems));
    }
    const numbers = ["padding", "border", "offset", "opacity", "stretch", "curve"] as const;
    function configure() {
      const l = t.letter;
      for (const k of [...numbers, "paper", "edge", "shadow", "rays"] as const) input(k).value = String(l[k]);
      input("gradient").checked = l.gradient;
      join.value = l.join ?? "";
      const fx = l.kind === "effect";
      find(".fx").hidden = !fx;
      find(".sound-looks").hidden = !fx;
      find(".join").hidden = !hasTail(l) || join.options.length < 2;
      find(".paper").previousElementSibling!.textContent = fx ? "Gradient" : "Paper";
      find("small").textContent = hasTail(l)
        ? "Drag in the preview to aim the tail. You can also pull the dot on the board."
        : "The preview updates as you type.";
      words.placeholder = fx ? (soundLooks[l.rays as SoundLook]?.sample ?? "whoosh") : "Type your line…";
      stage.classList.toggle("cuttable", hasTail(l));
    }
    const preview = () => {
      for (const b of root.querySelectorAll<HTMLButtonElement>(".sound-looks button"))
        b.setAttribute("aria-pressed", String(b.dataset.look === input("rays").value));
      const font = face.value === CLASSIC ? undefined : face.value;
      const l = {
        ...t.letter,
        gradient: input("gradient").checked,
        join: join.value || undefined,
        rays: input("rays").value as Balloon["letter"]["rays"],
      };
      for (const k of numbers) l[k] = +input(k).value;
      for (const k of ["paper", "edge", "shadow"] as const) l[k] = input(k).value;
      const size = Math.max(2, Math.min(3000, Number(input("size").value) || 24));
      const text = words.value || words.placeholder;
      const written = d.fonts?.textFont(face.value);
      const base = {
        ...t,
        text,
        hand: written?.hand && (t.font === font && t.hand ? carryLook(t.hand, t.text, text) : written.hand),
        letter: l,
        fontSize: size,
        color: input("ink").value,
        font,
        fontName: written?.fontName ?? (font === hadFont ? hadName : undefined),
        rot: (+input("tilt").value * Math.PI) / 180 || undefined,
      };
      t = fit(d, base, p, size * Number(input("wrap").value));
      if (l.join) t = linkBalloons([t, ...source.filter((i) => i.id === l.join)])[0] as Balloon;
      save.disabled = !words.value.trim() || !input("size").value || !input("size").validity.valid;
      const item = { ...t, panelId: undefined };
      const box = dragBox ?? inflate(itemBBox(item), Math.max(t.w, t.h) * 0.16);
      const c = previewCanvas(d.renderer, [item], 410, 244, null, box);
      stage.replaceChildren(c);
    };
    let drag: ((e: PointerEvent) => Vec) | undefined, dragBox: ReturnType<typeof inflate> | undefined;
    stage.onpointerdown = (e) => {
      if (!hasTail(t.letter) || e.button !== 0) return;
      const c = stage.querySelector("canvas")!,
        r = c.getBoundingClientRect();
      const box = (dragBox = inflate(itemBBox(t), Math.max(t.w, t.h) * 0.16));
      drag = (ev) => ({
        x: box.minX + ((ev.clientX - r.left) * (box.maxX - box.minX)) / r.width,
        y: box.minY + ((ev.clientY - r.top) * (box.maxY - box.minY)) / r.height,
      });
      stage.setPointerCapture(e.pointerId);
      join.value = "";
      t = pointAt(t, drag(e));
      preview();
    };
    stage.onpointermove = (e) => {
      if (drag) {
        t = pointAt(t, drag(e));
        preview();
      }
    };
    stage.onlostpointercapture = () => {
      drag = undefined;
      dragBox = undefined;
      preview();
    };
    function setSound(look: SoundLook) {
      const s = soundLooks[look];
      input("ink").value = s.color;
      input("tilt").value = String(s.tilt);
      t = { ...t, bold: look === "slash" ? true : undefined, letter: { ...soundStyle(look), cue: t.letter.cue } };
      configure();
    }
    for (const b of root.querySelectorAll<HTMLButtonElement>(".sound-looks button")) {
      b.onclick = () => {
        setSound(b.dataset.look as SoundLook);
        preview();
      };
    }
    root.oninput = (e) => {
      if (e.target === select) {
        const kind = select.value as LetterKind;
        if (kind === "effect") {
          if (face.value === CLASSIC) face.value = "caveat";
          setSound(soundFor(words.value));
        } else {
          if (t.letter.kind === "effect") input("tilt").value = "0";
          if (t.letter.kind === "effect" || input("ink").value === inkFor(t.letter.kind)) input("ink").value = inkFor(kind);
          t = { ...t, bold: original?.bold, letter: { ...lettering(kind), ...(kind === "own" ? { own } : {}), cue: t.letter.cue } };
          configure();
        }
      }
      preview();
      if (e.target === face || e.target === select)
        void d.fonts?.whenReady([t]).then(() => {
          if (ui.dialog.open && root.isConnected) preview();
        });
    };
    find("header button").onclick = close;
    const plain = find<HTMLButtonElement>(".plain");
    plain.hidden = !original?.letter;
    plain.onclick = () => {
      if (!original || source !== ed.items) return close();
      const text = d.renderer.fitText({ ...t, text: words.value || original.text, letter: undefined });
      ed.commit(
        source.map((i) => (i.id === t.id ? text : i)),
        "Plain text",
        [t.id],
      );
      close();
    };
    save.onclick = () => {
      if (source !== ed.items || ed.readOnly) return close();
      if (original)
        ed.commit(
          source.map((i) => (i.id === t.id ? t : i)),
          "Edit lettering",
          [t.id],
        );
      else if (replaces) ed.commit(source.map((i) => (i.id === t.id ? t : i)), "Speech bubble", [t.id]);
      else insert(d, drawn ? t : freeSpot(d, t));
      close();
    };
    configure();
    preview();
    if (t.font) void d.fonts?.whenReady([t]).then(() => {
      if (ui.dialog.open && root.isConnected) preview();
    });
    requestAnimationFrame(() => {
      if (root.isConnected) words.focus({ preventScroll: true });
    });
  });
}

export function tailHandle(d: StudioDeps) {
  const ed = d.editor,
    handle = document.createElement("button");
  handle.className = "tail-knob";
  handle.type = "button";
  handle.setAttribute("aria-label", "Move balloon tail");
  handle.title = "Drag to aim the tail. Arrow keys move it too.";
  handle.hidden = true;
  document.body.append(handle);
  const selected = () => {
    const i = ed.selection.size === 1 ? ed.selectedItems()[0] : undefined;
    return lettered(i) &&
      hasTail(i.letter) &&
      !i.locked &&
      !isHidden(i) &&
      ed.tool === "lasso" &&
      !ed.presenting &&
      !ed.readOnly
      ? i
      : undefined;
  };
  function move() {
    const t = selected();
    handle.hidden = !t;
    if (t) {
      const p = tailTip(t),
        v = worldToScreen(ed.view, p.x, p.y);
      handle.style.left = v.x + "px";
      handle.style.top = v.y + "px";
    }
  }
  ed.onChange(move);
  let source: Balloon | undefined;
  handle.onpointerdown = (e) => {
    if (e.button !== 0 || ed.inTransient) return;
    source = selected();
    if (!source) return;
    e.preventDefault();
    handle.setPointerCapture(e.pointerId);
    ed.beginTransient();
  };
  handle.onpointermove = (e) => {
    if (!source || !handle.hasPointerCapture(e.pointerId)) return;
    const changed = pointAt(source, screenToWorld(ed.view, e.clientX, e.clientY));
    ed.updateTransient(ed.items.map((i) => (i.id === changed.id ? changed : i)));
  };
  handle.onpointerup = () => {
    if (source) ed.endTransient("Aim balloon tail");
    source = undefined;
  };
  handle.onpointercancel = handle.onlostpointercapture = () => {
    if (source) ed.cancelTransient();
    source = undefined;
  };
  handle.onkeydown = (e) => {
    const t = selected();
    if (!t || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
    e.stopPropagation();
    e.preventDefault();
    const p = tailTip(t),
      step = (e.shiftKey ? 10 : 2) / ed.view.zoom;
    const changed = pointAt(t, {
      x: p.x + (e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0),
      y: p.y + (e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0),
    });
    ed.commit(
      ed.items.map((i) => (i === t ? changed : i)),
      "Aim balloon tail",
    );
  };
}
