import type { Editor } from "../editor/editor";
import type { AssetStore } from "../editor/assets";
import type { Recording } from "../editor/recording";
import { referencedAssets } from "../model/assets";
import type { ReplayFormat } from "../model/export";
import { sketchTape, Timeline } from "../model/replay";
import { isHidden } from "../model/types";
import type { Platform } from "../platform/platform";
import { paperColor, type Renderer } from "../render/renderer";
import { ratios, resolutions, videoProfile, type Ratio, type Resolution } from "../model/video";
import { availableSizes, drawReplay, renderReplay, type VideoFormat } from "./replay-export";
import type { WhiteyUI } from "./ui";
import { ICONS } from "./icons";
import mascot from "../../scripts/app-icon.svg?raw";
import "./explore.css";

// Share Whitey's hand-drawn face and paws with the app icon.
const camera = `<svg viewBox="-3 -3 146 135" aria-hidden="true" fill="none" stroke="#292538" color="#292538"
  stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round">
  ${mascot.slice(mascot.indexOf("<defs>"), mascot.indexOf("</defs>") + 7)}
  <use href="#whitey-alert"/>
  <g transform="rotate(-4 70 102)">
    <path fill="#ffc369" d="m99 92 21-9v37l-21-11Z"/>
    <rect x="31" y="78" rx="10" width="76" height="47" fill="#9380f6"/>
    <circle cx="69" cy="101" r="17" fill="white"/><circle cx="69" cy="101" r="10" fill="#51429d"/>
    <circle cx="66" cy="98" r="4" fill="white" stroke="none"/>
    <circle class="camera-light" cx="95" cy="89" r="5" fill="#ff667b"/>
    <use href="#whitey-paw" x="29" y="107"/><use href="#whitey-paw" x="111" y="106"/>
  </g></svg>`;

function clock(ms: number) {
  return Math.floor(ms / 60000) + ":" + String(Math.floor(ms / 1000) % 60).padStart(2, "0");
}

export function recordBadge(open: () => void) {
  const badge = document.createElement("button");
  badge.id = "record-badge";
  badge.innerHTML = camera + "<span>Pause & review</span>";
  badge.setAttribute("aria-label", "Pause and review time-lapse");
  badge.onclick = open;
  document.body.append(badge);
}

export function showReplay(ui: WhiteyUI, ed: Editor, rec: Recording, renderer: Renderer,
    assets: AssetStore, platform: Platform, name: string) {
  const recorded = rec.tape.frames.length > 0;
  const tape = recorded ? rec.tape : sketchTape(ed.items);
  const hidden = new Set(ed.items.filter(isHidden).map(i => i.id));
  const paper = paperColor(ed.look);
  ui.openDialog((root, close) => {
    root.classList.add("replay");
    root.innerHTML = `
      <header><div class="director">${camera}</div><div><h2>Time-lapse</h2><small></small></div>
        <button class="replay-close" aria-label="Close time-lapse">${ICONS.close}</button></header>
      <section class="replay-preview"><canvas width="800" height="450"></canvas><span class="replay-pixels"></span>
        <div class="replay-empty"><b>Your next stroke starts the story</b><span>Press Record, then draw on the board.</span></div>
      </section>
      <div class="transport">
        <button class="replay-play" aria-label="Play replay">▶</button>
        <input aria-label="Replay position" type="range" min="0" max="1000" value="1000"/>
        <output></output>
        <select aria-label="Playback speed"><option value=".5">0.5×</option><option value="1" selected>1×</option><option value="2">2×</option><option value="4">4×</option><option value="8">8×</option></select>
      </div>
      <fieldset>
        <label>Layout<select aria-label="Layout"><option value="landscape">Landscape · 16∶9</option><option value="square">Square · 1∶1</option><option value="portrait">Portrait · 9∶16</option></select></label>
        <label>Length<select aria-label="Length"><option value="0">Full length</option><option value="15">15 seconds</option><option value="30">30 seconds</option><option value="60">60 seconds</option></select></label>
        <label>Format<select aria-label="Format"><option value="gif">GIF</option></select></label>
        <label>Resolution<select aria-label="Resolution" disabled><option>…</option></select></label>
      </fieldset>
      <div class="replay-options"><label><input type="checkbox" class="omit"/> Leave out pictures and link cards</label>
        <label><input type="checkbox" class="reveal" checked/> Final reveal</label></div>
      <p class="replay-hint"></p>
      <div class="replay-actions"><button class="record secondary"></button>
        <button class="clear-replay" aria-label="Delete recording">${ICONS.trash}</button>
        <button class="save-replay primary"></button></div>
      <div class="replay-confirm" hidden><p>Delete this recording? Your board and exported files will stay as they are.</p>
        <button class="keep secondary">Keep</button><button class="delete secondary">Delete recording</button></div>
      <div class="replay-status" role="status"></div>`;
    const find = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
    const button = (s: string) => find<HTMLButtonElement>(s);
    const canvas = find<HTMLCanvasElement>("canvas");
    const play = button(".replay-play"), save = button(".save-replay"), start = button(".record");
    const seek = find<HTMLInputElement>(".transport input");
    const speed = find<HTMLSelectElement>(".transport select");
    const [shape, length, format, resolution] = root.querySelectorAll<HTMLSelectElement>("fieldset select");
    const pixels = find(".replay-pixels");
    if (innerWidth < 610 || innerHeight < 451) {
      ["Landscape", "Square", "Portrait"].forEach((title, i) => shape.options[i].text = title);
      length.options[0].text = "Full";
    }
    const omit = find<HTMLInputElement>(".omit"), reveal = find<HTMLInputElement>(".reveal");
    const message = find(".replay-status"), confirm = find(".replay-confirm");
    const empty = find(".replay-empty");
    const hint = find(".replay-hint");
    const meta = find("small");
    const controller = new AbortController();
    let exportJob: AbortController | null = null;
    let timeline = new Timeline(tape, hidden, false, ed.items);
    let pos = 1, raf = 0, ready = false;
    const duration = () => Number(length.value) * 1000 || timeline.length;
    meta.textContent = name + " · " + (recorded ? "Paused · " + Math.max(1, Math.ceil(rec.size / 1024)) + " KB" :
      (tape.frames.length ? "Layer replay · estimate" : "Recording off"));
    hint.textContent = recorded ? "Limit of 16 MB per board. Currently hidden layers stay out of the clip. Erased marks can appear earlier in the replay." :
      (tape.frames.length ? "This preview builds up the layers that remain. Record to capture future edits and erasing." :
        "Recordings stay on this device. Open Time-lapse again to pause, review or export. No audio or screen capture.");
    const paint = (target: HTMLCanvasElement, f: number) => drawReplay(target, timeline, renderer, paper, f, reveal.checked);
    function show(f: number) {
      pos = Math.min(1, Math.max(0, f));
      seek.value = String(Math.round(pos * 1000));
      find("output").textContent = clock(duration() * pos) + " / " + clock(duration());
      paint(canvas, pos);
    }
    function stop() {
      cancelAnimationFrame(raf);
      raf = 0;
      play.textContent = "▶";
      play.setAttribute("aria-label", "Play replay");
    }
    function refresh() {
      const disabled = !timeline.art.length || !ready;
      resolution.disabled = !ready || format.value === "gif";
      play.disabled = seek.disabled = !timeline.art.length || !previewReady;
      save.disabled = disabled && !exportJob;
      save.textContent = exportJob ? "Cancel export" : ready ? "Export " + format.selectedOptions[0].text : "Checking…";
      empty.hidden = !!timeline.art.length;
      if (!empty.hidden && tape.frames.length) empty.textContent = "No visible layers in this replay.";
      const [w, h] = ratios[shape.value as Ratio];
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const { width, height } = videoProfile(shape.value as Ratio, selectedSize(), duration());
      pixels.textContent = format.value === "gif"
        ? Math.round(480 * w / Math.max(w, h)) + " × " + Math.round(480 * h / Math.max(w, h))
        : width + " × " + height;
      pixels.hidden = disabled;
      show(pos);
    }
    start.textContent = recorded ? "Resume recording" : "Record";
    start.disabled = ed.readOnly;
    start.onclick = () => { close(); rec.start(); };
    button(".replay-close").onclick = close;
    button(".clear-replay").hidden = !recorded;
    button(".clear-replay").onclick = () => {
      stop();
      confirm.hidden = false;
      find(".replay-actions").hidden = true;
      button(".keep").focus();
    };
    button(".keep").onclick = () => { confirm.hidden = true; find(".replay-actions").hidden = false; };
    button(".delete").onclick = async () => {
      button(".delete").disabled = true;
      try {
        await rec.clear();
        if (!controller.signal.aborted) close();
        ui.toast("Recording deleted. Your board is unchanged.");
      } catch { message.textContent = "Couldn’t delete this recording. Please try again."; button(".delete").disabled = false; }
    };
    play.onclick = () => {
      if (raf) return stop();
      if (pos >= 1) show(0);
      play.textContent = "Ⅱ";
      play.setAttribute("aria-label", "Pause replay");
      let last = performance.now();
      const step = (now: number) => {
        show(pos + Math.max(0, now - last) * Number(speed.value) / duration());
        last = now;
        if (pos >= 1) stop();
        else raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    };
    seek.oninput = () => { stop(); show(Number(seek.value) / 1000); };
    omit.onchange = () => { stop(); timeline = new Timeline(tape, hidden, omit.checked, ed.items); updateMessage(); refresh(); };
    let choices: Record<VideoFormat, Resolution[]> = { mp4: [], webm: [] };
    let preferred: Resolution = 720;
    let request = 0;
    const files = referencedAssets(timeline.art);
    function updateMessage() {
      message.textContent = files.some(f => assets.isMissing(f)) && !omit.checked
        ? "Some pictures are unavailable. Review the preview before exporting." : "";
    }
    const selectedSize = () => Number(resolution.value || 720) as Resolution;
    function showSizes() {
      updateMessage();
      if (format.value === "gif") {
        resolution.replaceChildren(new Option("480 px", ""));
      } else {
        const supported = choices[format.value as VideoFormat];
        const chosen = supported.filter(s => s <= preferred).at(-1) ?? supported[0];
        resolution.replaceChildren(...resolutions.map(size => {
          const label = shape.value === "square" ? (size === 720 ? 960 : size) + " px" :
            size === 2160 ? "4K" : size + "p";
          const allowed = supported.includes(size);
          const option = new Option(label + (allowed ? "" : " · unavailable"), String(size));
          option.disabled = !allowed;
          return option;
        }));
        resolution.value = String(chosen);
        if (chosen !== preferred && !message.textContent) {
          message.textContent = "Your device supports " + resolution.selectedOptions[0].text + " for this layout and format. Check the size before exporting.";
        }
      }
      refresh();
    }
    // A cold video encoder can take seconds to answer. Previewing only needs
    // the artwork. Keep export gated on both the artwork and supported sizes.
    let previewReady = files.length === 0;
    const loaded = assets.whenLoaded(files).then(() => {
      if (previewReady || controller.signal.aborted) return;
      previewReady = true;
      refresh();
    });
    async function checkSizes() {
      stop();
      const id = ++request;
      const previous = id > 1 ? format.value : "";
      ready = false;
      format.disabled = true;
      refresh();
      const [available] = await Promise.all([availableSizes(shape.value as Ratio, duration()), loaded]);
      if (controller.signal.aborted || id !== request) return;
      choices = available;
      const kinds: string[] = [];
      if (choices.mp4.length) kinds.push("mp4");
      if (choices.webm.length) kinds.push("webm");
      kinds.push("gif");
      format.replaceChildren(...kinds.map(f => new Option(f === "webm" ? "WebM" : f.toUpperCase(), f)));
      if (kinds.includes(previous)) format.value = previous;
      format.disabled = false;
      ready = true;
      showSizes();
      if (previous && previous !== format.value && !message.textContent) {
        message.textContent = previous.toUpperCase() + " is unavailable for this layout. Check the new format before exporting.";
      }
    }
    length.onchange = shape.onchange = checkSizes;
    format.onchange = () => { stop(); showSizes(); };
    resolution.onchange = () => { preferred = selectedSize(); updateMessage(); refresh(); };
    reveal.onchange = () => { stop(); updateMessage(); refresh(); };
    const busy = (on: boolean) => {
      root.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLButtonElement>("input,select,button").forEach(b => {
        if (b !== save && !b.classList.contains("replay-close")) b.disabled = on;
      });
      start.disabled = on || ed.readOnly;
      if (on) save.textContent = "Cancel export";
      else refresh();
    };
    save.onclick = async () => {
      if (exportJob) return exportJob.abort();
      stop();
      const job = exportJob = new AbortController();
      const kind = format.value as ReplayFormat;
      busy(true);
      message.textContent = "Preparing your clip…";
      try {
        const palette = [paper, ...timeline.art.flatMap(i => "color" in i ? [i.color, ...(i.type === "text" ? (i.marks ?? []).flatMap(m => [m.color ?? "", m.back ?? ""]) : [])] : "")];
        const bytes = await renderReplay(kind, shape.value as Ratio, duration(), palette, (target, f) => {
          paint(target, f);
          message.textContent = "Creating " + kind.toUpperCase() + " · " + Math.round(f * 100) + "%";
        }, job.signal, selectedSize());
        job.signal.throwIfAborted();
        save.disabled = true;
        const file = await platform.saveExportFile("Whitey time-lapse." + kind, bytes, kind);
        message.textContent = file ? "Saved " + file : "Export cancelled";
      } catch (error) {
        message.textContent = job.signal.aborted ? "Export cancelled" :
          (error instanceof Error ? error.message : "Couldn’t save. Try a different format.");
      } finally {
        exportJob = null;
        if (!controller.signal.aborted) busy(false);
      }
    };
    const cleanup = () => {
      if (ui.dialog.open && root.isConnected) return;
      ui.dialog.removeEventListener("close", cleanup);
      stop();
      exportJob?.abort();
      controller.abort();
      canvas.width = 0;
    };
    ui.dialog.addEventListener("close", cleanup);
    void checkSizes();
  });
}
