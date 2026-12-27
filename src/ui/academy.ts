import { academyInk, course, lessons, nextLesson, SHEET, type Lesson } from "../model/academy";
import { pressure } from "../model/pen-controls";
import type { StrokeItem } from "../model/types";
import { loadAcademy, saveAcademy } from "../platform/academy";
import { visibleOn } from "../model/night";
import { paintStroke } from "../render/renderer";
import { theme } from "./theme";
import type { StudioDeps } from "./export";
import { ICONS, LOGO } from "./icons";
import "./academy.css";

const box = `0 0 ${SHEET.width} ${SHEET.height}`;

// Only bundled drawing instructions are inserted as SVG. An earlier construction line fades
// once it has done its job, but the learner's own strokes never change with the guide.
function paths(lesson: Lesson, index: number) {
  return lesson.steps.slice(0, index + 1).map((step, i) => {
    const kind = i === index ? "now" : step.construction ? "faint" : "earlier";
    return `<g class="${kind}">${step.strokes.map((path) => `<path d="${path}"/>`).join("")}</g>`;
  }).join("");
}

function demonstration(svg: SVGSVGElement, hint: HTMLElement) {
  let frame = 0;
  function stop() {
    cancelAnimationFrame(frame);
    hint.textContent = "Your turn";
    svg.querySelector("circle")?.remove();
    svg.querySelectorAll("path").forEach((path) => {
      path.removeAttribute("stroke-dashoffset");
      path.removeAttribute("stroke-dasharray");
    });
  }
  function play(lesson: Lesson, index: number, animate: boolean) {
    stop();
    svg.innerHTML = paths(lesson, index);
    hint.hidden = index === lesson.steps.length;
    if (!animate) return;
    hint.textContent = "Watch the line";
    const dot = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    dot.setAttribute("r", "6");
    const lines = [...svg.querySelectorAll<SVGPathElement>(".now path")].map((path) => {
      const length = path.getTotalLength();
      path.setAttribute("stroke-dasharray", String(length));
      path.setAttribute("stroke-dashoffset", String(length));
      return { path, length, ms: Math.max(300, Math.min(length * 4, 1700)) };
    });
    let start = 0;
    const tick = (time: number) => {
      const { path, length, ms } = lines[0];
      if (!start) start = time;
      const distance = Math.min(1, (time - start) / ms) * length;
      path.setAttribute("stroke-dashoffset", String(length - distance));
      const point = path.getPointAtLength(distance);
      dot.setAttribute("cx", String(point.x));
      dot.setAttribute("cy", String(point.y));
      if (!dot.parentNode) svg.append(dot);
      if (time - start > ms + 110) {
        lines.shift();
        if (!lines.length) return stop();
        start = time;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  }
  return { play, stop };
}

export type PracticeDraft = { ink: StrokeItem[]; beforeRetry?: StrokeItem[] };
type Draft = PracticeDraft & { step: number };

const PRACTICE_INK = "#2f3047";

/** Both guided lessons and board references use the same pointer handling and local undo. */
export function practicePad(root: HTMLElement, { editor, ui }: Pick<StudioDeps, "editor" | "ui">,
                            draft: () => PracticeDraft, paper: string, onStart?: () => void) {
  const canvas = root.querySelector<HTMLCanvasElement>(".academy-ink")!;
  const undo = root.querySelector<HTMLButtonElement>(".academy-undo")!;
  const retry = root.querySelector<HTMLButtonElement>(".academy-retry")!;
  const add = root.querySelector<HTMLButtonElement>(".academy-add")!;
  function controls() {
    const current = draft();
    undo.disabled = !current.ink.length && !current.beforeRetry;
    add.disabled = retry.disabled = !current.ink.length;
  }
  // Use a fixed logical sheet so the guide, pen samples and ink stay aligned across rotations.
  const scale = 3;
  canvas.width = SHEET.width * scale;
  canvas.height = SHEET.height * scale;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(scale, scale);
  let active: { pointer: number; stroke: StrokeItem } | undefined;
  let frame = 0;
  function paint() {
    cancelAnimationFrame(frame);
    ctx.clearRect(0, 0, SHEET.width, SHEET.height);
    for (const s of draft().ink) paintStroke(ctx, s);
    if (active) paintStroke(ctx, active.stroke, false);
  }
  function sample(e: PointerEvent) {
    if (!active) return;
    const bounds = canvas.getBoundingClientRect();
    const events = e.getCoalescedEvents?.();
    const { stroke } = active;
    const points = stroke.points.slice();
    for (const event of events?.length ? events : [e]) {
      const x = Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width)) * SHEET.width;
      const y = Math.min(1, Math.max(0, (event.clientY - bounds.top) / bounds.height)) * SHEET.height;
      if (points.at(-3) === x && points.at(-2) === y) continue;
      points.push(x, y, stroke.pressure ? pressure(event.pressure, editor.penControls.feel) : 0.5);
    }
    active.stroke = { ...stroke, points };
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(paint);
  }
  function cancel() {
    const pointer = active?.pointer;
    active = undefined;
    if (pointer !== undefined && canvas.hasPointerCapture(pointer)) canvas.releasePointerCapture(pointer);
    paint();
  }
  canvas.onpointerdown = (e) => {
    if (active || e.button !== 0 || !e.isPrimary) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    onStart?.();
    active = { pointer: e.pointerId, stroke: {
      type: "stroke", id: "practice", width: 3.6, pressure: e.pointerType === "pen", color: visibleOn(PRACTICE_INK, paper), points: [],
    }};
    sample(e);
  };
  canvas.onpointermove = (e) => {
    if (active?.pointer === e.pointerId) sample(e);
  };
  canvas.onpointerup = (e) => {
    if (active?.pointer !== e.pointerId) return;
    sample(e);
    const current = draft();
    current.ink = [...current.ink, active.stroke];
    current.beforeRetry = undefined;
    active = undefined;
    paint();
    controls();
  };
  canvas.onpointercancel = canvas.onlostpointercapture = (e) => {
    if (active?.pointer === e.pointerId) cancel();
  };
  function refresh() {
    cancel();
    controls();
  }
  undo.onclick = () => {
    const current = draft();
    current.ink = current.beforeRetry ?? current.ink.slice(0, -1);
    current.beforeRetry = undefined;
    refresh();
  };
  retry.onclick = () => {
    const current = draft();
    current.beforeRetry = current.ink;
    current.ink = [];
    refresh();
  };
  // Clearing a sheet disables Retry, moving focus out of the controls in WebView2.
  function keydown(e: KeyboardEvent) {
    if (!root.isConnected || !ui.dialog.open) return;
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z") {
      e.preventDefault();
      undo.click();
    }
  }
  document.addEventListener("keydown", keydown);
  function dispose() {
    document.removeEventListener("keydown", keydown);
    cancel();
    canvas.width = 0;
  }
  return { refresh, dispose };
}

export function openAcademy({ ui, editor }: StudioDeps) {
  if (editor.readOnly || editor.inTransient || editor.presenting) return;
  ui.openDialog((root, close) => {
    root.classList.add("academy");
    root.innerHTML = `<header>
      <h2>${LOGO} Whitey’s Drawing Academy</h2>
      <div class="academy-progress"><span></span><progress aria-label="Lessons finished" max="${lessons.length}"></progress></div>
      <button class="academy-close" aria-label="Close Academy">${ICONS.close}</button>
    </header>
    <button aria-label="All lessons" aria-expanded="false" class="academy-toggle"><span></span>All lessons ${ICONS.chevron}</button>
    <nav aria-label="Drawing lessons"></nav>
    <section class="academy-lesson">
      <div class="academy-copy" aria-live="polite">
        <div><h3 tabindex="-1"></h3><strong></strong></div>
        <p></p>
      </div>
      <div class="academy-paper">
        <svg class="academy-guide" aria-hidden="true" viewBox="${box}"></svg>
        <canvas class="academy-ink" aria-label="Practice pad"></canvas>
        <small class="academy-hint" role="status"></small>
      </div>
      <div class="academy-tools">
        <button class="academy-replay" aria-label="Replay step">${ICONS.reset}Replay<span> step</span></button>
        <button class="academy-undo" aria-label="Undo" title="Undo (Ctrl+Z)">${ICONS.undo}<span>Undo</span></button>
        <button class="academy-retry" aria-label="Retry" title="Retry on a fresh sheet">${ICONS.trash}<span>Retry</span></button>
        <label>Guide <input aria-label="Guide" type="range" min="0" max="100" step="5" value="60"><output></output></label>
      </div>
      <footer>
        <button class="academy-add" title="Keep your drawing as editable ink">${ICONS.pen}Add to board</button>
        <button class="academy-back">Back</button>
        <button class="academy-next"></button>
      </footer>
      <small class="academy-note">Draw on the dots. Only lines you add to the board stay after you close.</small>
    </section>`;
    const find = <T extends Element = HTMLButtonElement>(selector: string) => root.querySelector<T>(selector)!;
    const nav = find<HTMLElement>("nav");
    const toggle = find(".academy-toggle");
    const guide = find<SVGSVGElement>(".academy-guide");
    const fade = find<HTMLInputElement>("input");
    const replay = find(".academy-replay");
    const back = find(".academy-back");
    const next = find(".academy-next");
    const add = find(".academy-add");
    const title = find<HTMLElement>("h3");
    const demo = demonstration(guide, find(".academy-hint"));
    const progress = loadAcademy();
    const drafts = new Map<string, Draft>();
    let lesson = lessons.find((l) => l.id === progress.current)!;
    let draft: Draft;
    let warned = false;
    let practiceOpacity = fade.value;
    const pad = practicePad(root, { editor, ui }, () => draft, theme.paper, demo.stop);
    const motion = matchMedia("(prefers-reduced-motion: reduce)");

    function save(current = lesson.id) {
      if (!saveAcademy({ ...progress, current }) && !warned) {
        warned = true;
        ui.toast("Your device couldn’t save lesson progress. You can still practice.");
      }
    }
    function showGuide() {
      guide.style.opacity = String(Number(fade.value) / 100);
      find("output").textContent = fade.value + "%";
      fade.setAttribute("aria-valuetext", fade.value + "%");
    }
    function drawer(open: boolean) {
      root.classList.toggle("show-lessons", open);
      toggle.setAttribute("aria-expanded", String(open));
    }
    function navigation() {
      find(".academy-progress span").textContent = `${progress.done.length} of ${lessons.length} lessons`;
      find<HTMLProgressElement>("progress").value = progress.done.length;
      nav.replaceChildren();
      course.forEach((level, i) => {
        const active = level.lessons.includes(lesson);
        const name = `Level ${i + 1}`;
        const button = document.createElement("button");
        const group = document.createElement("div");
        const first = level.lessons[0];
        const unfinished = level.lessons.find((l) => !progress.done.includes(l.id));
        button.innerHTML = `<svg viewBox="${box}" aria-hidden="true">${paths(first, first.steps.length)}</svg>
          <span><small>${name}</small>${level.title}</span>${unfinished ? "" : ICONS.check}`;
        button.setAttribute("aria-label", name + ", " + level.title);
        button.setAttribute("aria-expanded", String(active));
        button.onclick = () => choose(active ? lesson : unfinished ?? first);
        group.append(button);
        nav.append(group);
        if (!active) return;
        find(".academy-toggle span").textContent = name + " · " + level.title;
        for (const choice of level.lessons) {
          const jump = document.createElement("button");
          jump.innerHTML = (progress.done.includes(choice.id) ? ICONS.check : "<i></i>") + choice.title;
          if (choice === lesson) jump.setAttribute("aria-current", "step");
          jump.onclick = () => choose(choice);
          group.append(jump);
        }
      });
    }
    function step(index: number) {
      pad.refresh();
      draft.step = index;
      const review = index === lesson.steps.length;
      const done = review && !nextLesson(progress);
      title.textContent = review ? done ? "All six levels complete!" : "You did it!" : lesson.title;
      find("strong").textContent = review ? "Try it your way" : `Step ${index + 1} of ${lesson.steps.length}`;
      find(".academy-copy p").textContent = review ? lesson.challenge : lesson.steps[index].instruction;
      replay.hidden = review;
      back.disabled = index === 0;
      next.textContent = review ? done ? "Finish" : "Next lesson"
        : index === lesson.steps.length - 1 ? "Finish lesson" : "Next step";
      fade.value = review && draft.ink.length ? "0" : practiceOpacity;
      demo.play(lesson, index, !review && !motion.matches && Number(fade.value) > 0);
      showGuide();
    }
    function choose(choice: Lesson) {
      lesson = choice;
      progress.current = lesson.id;
      draft = drafts.get(lesson.id) ?? { ink: [], step: 0 };
      drafts.set(lesson.id, draft);
      drawer(false);
      navigation();
      step(draft.step);
      if (root.isConnected) {
        save();
        title.focus({ preventScroll: true });
        nav.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest" });
      }
    }

    toggle.onclick = () => drawer(!root.classList.contains("show-lessons"));
    find(".academy-close").onclick = close;
    fade.oninput = () => {
      if (draft.step < lesson.steps.length) practiceOpacity = fade.value;
      if (fade.value === "0") demo.stop();
      showGuide();
    };
    replay.onclick = () => {
      if (fade.value === "0") fade.value = practiceOpacity = "60";
      showGuide();
      demo.play(lesson, draft.step, true);
    };
    back.onclick = () => step(draft.step - 1);
    next.onclick = () => {
      if (draft.step === lesson.steps.length) {
        const following = nextLesson(progress);
        if (following) choose(following);
        else close();
        return;
      }
      if (draft.step === lesson.steps.length - 1) {
        if (!progress.done.includes(lesson.id)) progress.done = [...progress.done, lesson.id];
        save(nextLesson(progress)?.id);
        navigation();
      }
      step(draft.step + 1);
    };
    add.onclick = () => {
      if (editor.readOnly || editor.presenting || editor.inTransient || !draft.ink.length || !ui.dialog.open) return;
      const ink = academyInk(draft.ink, editor.view, editor.viewportW, editor.viewportH)
        .map((s) => ({ ...s, color: visibleOn(PRACTICE_INK, editor.paper) }));
      editor.setTool("lasso");
      editor.commit([...editor.items, ...ink], "Add practice drawing", ink.map((s) => s.id));
      close();
    };
    function cleanup() {
      if (root.isConnected && ui.dialog.open) return;
      ui.dialog.removeEventListener("close", cleanup);
      demo.stop();
      pad.dispose();
      drafts.clear();
      draft = { ink: [], step: 0 };
    }
    ui.dialog.addEventListener("close", cleanup);
    choose(lesson);
  });
}
