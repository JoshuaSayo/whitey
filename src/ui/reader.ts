import { referencedAssets } from "../model/assets";
import { DESKTOP_LIMITS, MOBILE_LIMITS } from "../model/export";
import { bboxIntersects, itemBBox } from "../model/geometry";
import { insidePanel } from "../model/masks";
import { readerIndex } from "../model/reader-index";
import { episode, slicePlan } from "../model/panels";
import { packSlices } from "../model/zip";
import type { Panel } from "../model/types";
import { canvasBytes, rasterize } from "../render/export";
import { paperColor } from "../render/renderer";
import type { StudioDeps } from "./export";
import { ICONS } from "./icons";

export function openReader(d: StudioDeps, id: string | undefined, add: () => void, edit: (p: Panel) => void) {
  const { editor: ed, ui, platform, assets } = d;
  const board = ed.items;
  const all = episode(board);
  ui.openDialog((root, close) => {
    root.classList.add("art-dialog", "reader");
    root.innerHTML = `<header><h2>${ICONS.panels} Panels &amp; reader</h2><button aria-label="Close reader">${ICONS.close}</button></header>
      <div class="reader-layout">
        <div class="reader-paper" tabindex="0" aria-label="Scroll episode"><div class="reader-track"><canvas></canvas></div></div>
        <section>
          <div class="reader-nav"><button class="autoplay secondary">▶ Scroll</button><select aria-label="Scroll speed"><option value="25">Slow</option><option value="55" selected>Normal</option><option value="110">Fast</option></select></div>
          <div class="reader-nav">
            <label class="reader-width">Phone width <input aria-label="Phone width" type="range" min="200" max="410" value="340"/></label>
            <label>Screen<select class="ratio" aria-label="Phone screen ratio"><option value="0">Fit</option><option value="16">9 × 16</option><option value="19.5">9 × 19.5</option><option value="20">9 × 20</option></select></label>
          </div>
          <div class="reader-nav"><button class="edit secondary">Edit panel</button><button class="add secondary">+ Panel</button></div>
          <details class="panel-jumps"><summary>Panel navigator</summary><div></div></details>
          <h3>Export preview</h3>
          <label>Artwork<select aria-label="Export artwork" class="scope"><option value="">Entire episode</option></select></label>
          <div class="reader-nav">
            <label>Width<select aria-label="Output width" class="width"><option>800</option><option>1080</option><option>1440</option><option>2160</option></select></label>
            <label>PNG files<select aria-label="Slice height" class="slice"><option value="0">One strip</option><option value="1280">1280 px</option><option value="1600">1600 px</option><option value="2048">2048 px</option><option value="custom">Custom</option></select></label>
          </div>
          <label class="slice-length" hidden>Height in pixels<input type="number" inputmode="numeric" aria-label="Custom slice height" min="64" max="16384" value="1600"></label>
          <details class="cut-tools" hidden><summary>Preview slices &amp; adjust cuts</summary>
            <div class="reader-nav"><button class="prev-cut secondary" aria-label="Previous slice">‹</button><select aria-label="Preview slice" class="cut-choice"></select><button class="next-cut secondary" aria-label="Next slice">›</button></div>
            <img alt="Preview of exported slice" class="cut-preview">
            <label class="art-zoom">Cut at row<input type="range" aria-label="Cut at row" class="cut-row"><output></output></label>
            <button class="auto-cut secondary">Reset automatic cuts</button>
          </details>
          <small class="check-type"></small>
          <small role="status"></small>
          <button class="primary">Export PNG</button>
        </section>
      </div>`;
    const find = <T extends HTMLElement>(q: string) => root.querySelector<T>(q)!;
    const btn = (q: string) => find<HTMLButtonElement>(q);
    const sel = (q: string) => find<HTMLSelectElement>(q);
    btn("header button").onclick = close;
    if (!all.panels.length) {
      root.classList.add("reader-empty");
      find(".reader-layout").innerHTML = `<div class="panel-sample" aria-hidden="true"><i>✦</i><i>☾</i><i>✧</i></div>
        <section><h3>Start your episode</h3><p>Add a panel here, or select a rectangle or ellipse on the board and choose Panel. The Webtoon episode template comes with eight panels.</p>
          <button class="primary">Create panel</button></section>`;
      btn(".primary").disabled = ed.readOnly;
      btn(".primary").onclick = () => {
        close();
        add();
      };
      return;
    }
    const area = find(".reader-paper"),
      track = find(".reader-track"),
      canvas = find<HTMLCanvasElement>("canvas");
    const ctx = canvas.getContext("2d")!,
      paper = paperColor(ed.look);
    const scope = sel(".scope"),
      width = sel(".width"),
      slice = sel(".slice"),
      speed = sel(".reader-nav select");
    const status = find("small[role=status]"),
      save = btn(".primary"),
      play = btn(".autoplay");
    const phone = find<HTMLInputElement>(".reader-width input");
    const length = find<HTMLInputElement>(".slice-length input");
    const ratio = sel(".ratio");
    const limits = platform.mobile ? MOBILE_LIMITS : DESKTOP_LIMITS;
    all.panels.forEach((p, i) => scope.add(new Option(p.panel.name || "Panel " + (i + 1), p.id)));
    if (id) scope.value = id;
    let reel = all,
      plan: ReturnType<typeof slicePlan> = [],
      scale = 1,
      top = 0,
      ready = false;
    let running = false,
      raf = 0,
      last = 0,
      offset = 0,
      cancelled = false,
      busy = false;
    const alive = () => root.isConnected && ui.dialog.open;
    const cuts = find<HTMLDetailsElement>(".cut-tools"),
      choice = sel(".cut-choice"),
      row = find<HTMLInputElement>(".cut-row");
    const warnings = find(".check-type"),
      nav = find<HTMLDetailsElement>(".panel-jumps");
    const overrides: number[] = [];
    let visible = readerIndex(all.art, all.bounds);
    let texts = all.art.filter((i) => i.type === "text" || i.type === "note");
    let cutWarning = "";
    function readability() {
      const small = texts.filter((i) => i.fontSize * scale < 12).length;
      warnings.textContent = [
        small ? small + " text layer" + (small === 1 ? "" : "s") + " below 12 px at this phone width." : "",
        cutWarning,
      ]
        .filter(Boolean)
        .join(" ");
      warnings.hidden = !warnings.textContent;
    }
    // A viewport-sized canvas keeps a long phone preview out of a giant bitmap.
    function paint() {
      if (!alive() || !area.clientWidth) return;
      const b = reel.bounds;
      const previous = scale;
      scale = area.clientWidth / Math.max(1, b.maxX - b.minX);
      if (previous !== scale) readability();
      const high = Math.max(1, Math.ceil(scale * (b.maxY - b.minY)));
      track.style.height = high + "px";
      const px = Math.min(devicePixelRatio || 1, 2);
      const w = Math.round(area.clientWidth * px),
        h = Math.round(Math.min(high, area.clientHeight) * px);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      canvas.style.width = area.clientWidth + "px";
      canvas.style.height = h / px + "px";
      canvas.style.top = area.scrollTop + "px";
      top = b.minY + area.scrollTop / scale;
      const k = px * scale;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = paper;
      ctx.fillRect(0, 0, w, h);
      ctx.setTransform(k, 0, 0, k, -b.minX * k, -top * k);
      const view = { ...b, minY: top, maxY: top + h / k };
      d.renderer.drawItemsAt(ctx, visible(view), k);
      if (plan.length > 1) {
        ctx.save();
        ctx.lineWidth = 1 / scale;
        ctx.strokeStyle = "#7751e8";
        ctx.setLineDash([5 / scale, 4 / scale]);
        ctx.beginPath();
        for (const part of plan.slice(1)) {
          ctx.moveTo(b.minX, part.bbox.minY);
          ctx.lineTo(b.maxX, part.bbox.minY);
        }
        ctx.stroke();
        ctx.restore();
      }
    }
    function stop() {
      running = false;
      cancelAnimationFrame(raf);
      play.textContent = "▶ Scroll";
    }
    function tick(now: number) {
      if (!alive() || !running) return stop();
      offset += (Math.min(100, now - last) * Number(speed.value)) / 1000;
      last = now;
      area.scrollTop = offset;
      if (area.scrollTop + area.clientHeight >= area.scrollHeight - 1) stop();
      else raf = requestAnimationFrame(tick);
    }
    play.onclick = () => {
      if (running) return stop();
      if (area.scrollTop + area.clientHeight >= area.scrollHeight - 1) area.scrollTop = 0;
      offset = area.scrollTop;
      last = performance.now();
      running = true;
      play.textContent = "Ⅱ Pause";
      raf = requestAnimationFrame(tick);
    };
    area.onscroll = paint;
    area.onpointerdown = area.onwheel = stop;
    function resizePhone() {
      stop();
      const r = +ratio.value / 9;
      // Shrink to the available column, preserving the ratio of the drawing area.
      area.style.width = phone.value + "px";
      area.style.height = "";
      if (r) {
        const maxHeight = Math.max(170, window.innerHeight * (window.innerWidth <= 520 ? 0.48 : 0.72));
        const inner = Math.min(area.clientWidth, Math.floor(maxHeight / r));
        area.style.width = inner + area.offsetWidth - area.clientWidth + "px";
        area.style.height = Math.round(inner * r) + area.offsetHeight - area.clientHeight + "px";
      }
      paint();
    }
    phone.oninput = ratio.onchange = resizePhone;
    const observer = new ResizeObserver(paint);
    observer.observe(area);
    window.addEventListener("resize", resizePhone);
    // Generate thumbnails only when near the visible part of the navigator.
    const thumbs = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting || !ready) continue;
        const el = entry.target as HTMLButtonElement;
        const p = all.panels[Number(el.dataset.i)];
        const img = el.querySelector("img")!;
        if (!img.hasAttribute("src")) {
          const b = itemBBox(p);
          const k = Math.min(160 / Math.max(1, b.maxX - b.minX), 96 / Math.max(1, b.maxY - b.minY));
          const thumbnail = rasterize(
            d.renderer,
            members.get(p.id) ?? [p],
            b,
            Math.max(1, Math.ceil((b.maxX - b.minX) * k)),
            Math.max(1, Math.ceil((b.maxY - b.minY) * k)),
            paper,
          );
          img.src = thumbnail.toDataURL();
          thumbnail.width = thumbnail.height = 0;
        }
        thumbs.unobserve(el);
      }
    });
    const members = new Map<string, typeof all.art>();
    for (const i of all.art) {
      const key = i.panelId || i.id;
      let group = members.get(key);
      if (!group) {
        group = [];
        members.set(key, group);
      }
      group.push(i);
    }
    function navigator() {
      if (!nav.open || !ready || nav.querySelector("button")) return;
      const list = nav.querySelector("div")!;
      all.panels.forEach((p, i) => {
        const b = document.createElement("button"),
          im = document.createElement("img");
        im.alt = "";
        b.type = "button";
        b.dataset.i = String(i);
        b.append(im, document.createTextNode(p.panel.name || "Panel " + (i + 1)));
        b.onclick = () => {
          if (busy) return;
          stop();
          if (scope.value) {
            scope.value = "";
            changeReel();
          }
          area.scrollTop = (itemBBox(p).minY - all.bounds.minY) * scale;
          paint();
          area.scrollIntoView({ block: "nearest" });
        };
        list.append(b);
        thumbs.observe(b);
      });
    }
    nav.ontoggle = navigator;
    const cleanup = () => {
      if (alive()) return;
      cancelled = true;
      stop();
      observer.disconnect();
      thumbs.disconnect();
      window.removeEventListener("resize", resizePhone);
      canvas.width = canvas.height = 0;
      ui.dialog.removeEventListener("close", cleanup);
    };
    ui.dialog.addEventListener("close", cleanup);
    canvas.onclick = (e) => {
      if (busy) return;
      const rect = canvas.getBoundingClientRect();
      const pt = { x: reel.bounds.minX + (e.clientX - rect.left) / scale, y: top + (e.clientY - rect.top) / scale };
      const p = reel.panels.find((p) => insidePanel(p, pt));
      if (p) {
        close();
        if (!p.locked && !ed.readOnly) {
          ed.setTool("lasso");
          ed.select([p.id]);
        }
        ed.revealItems([p.id]);
      }
    };
    btn(".add").onclick = () => {
      close();
      add();
    };
    btn(".edit").onclick = () => {
      const p =
        reel.panels.find((i) =>
          bboxIntersects(itemBBox(i), { ...reel.bounds, minY: top, maxY: top + area.clientHeight / scale }),
        ) ?? reel.panels[0];
      if (p.locked) return ui.toast("Unlock this panel in Layers to edit it.");
      close();
      edit(p);
    };
    let previewFrame = 0;
    function previewCut(jump = false) {
      if (!cuts.open || !plan.length || !ready || cuts.hidden) return;
      const index = Math.max(0, Math.min(choice.selectedIndex, plan.length - 1)),
        part = plan[index];
      const start = plan.slice(0, index).reduce((n, p) => n + p.height, 0);
      const total = plan.reduce((n, p) => n + p.height, 0),
        end = start + part.height;
      btn(".prev-cut").disabled = index === 0;
      btn(".next-cut").disabled = index === plan.length - 1;
      row.parentElement!.hidden = index === plan.length - 1;
      row.min = String(start + 1);
      row.max = String(Math.min(total - 1, start + (slice.value === "custom" ? +length.value : +slice.value)));
      row.value = String(end);
      row.nextElementSibling!.textContent = String(end);
      if (jump) {
        stop();
        area.scrollTop = (part.bbox.minY - reel.bounds.minY) * scale;
        paint();
      }
      cancelAnimationFrame(previewFrame);
      previewFrame = requestAnimationFrame(() => {
        if (!alive() || !cuts.open) return;
        const k = Math.min(1, 440 / part.width, 500 / part.height);
        const c = rasterize(
          d.renderer,
          visible(part.bbox),
          part.bbox,
          Math.max(1, Math.ceil(part.width * k)),
          Math.max(1, Math.ceil(part.height * k)),
          paper,
        );
        find<HTMLImageElement>(".cut-preview").src = c.toDataURL();
        c.width = c.height = 0;
      });
    }
    cuts.ontoggle = () => previewCut(true);
    choice.onchange = () => previewCut(true);
    btn(".prev-cut").onclick = () => {
      choice.selectedIndex--;
      previewCut(true);
    };
    btn(".next-cut").onclick = () => {
      choice.selectedIndex++;
      previewCut(true);
    };
    row.oninput = () => {
      const i = choice.selectedIndex;
      if (i < 0) return;
      overrides.length = i;
      overrides[i] = +row.value;
      check();
      if (plan[i]) area.scrollTop = (plan[i].bbox.maxY - reel.bounds.minY) * scale - area.clientHeight / 2;
    };
    btn(".auto-cut").onclick = () => {
      overrides.length = 0;
      check();
    };
    function check() {
      if (busy) return;
      plan = [];
      cutWarning = "";
      save.disabled = true;
      btn(".add").disabled = btn(".edit").disabled = ed.readOnly;
      try {
        const custom = slice.value === "custom";
        length.parentElement!.hidden = !custom;
        if (custom && (!Number.isInteger(+length.value) || +length.value < 64 || +length.value > limits.maxSide))
          throw Error("Enter a slice height from 64 to " + limits.maxSide + " px.");
        const parts = slicePlan(
          reel.bounds,
          +width.value,
          custom ? +length.value : +slice.value || 250000,
          reel.art,
          overrides,
        );
        if (parts.some((p) => p.height > limits.maxSide || p.width * p.height > limits.maxArea))
          throw Error("Too tall for one picture. Choose a slice height.");
        plan = parts;
        cuts.hidden = parts.length <= 1;
        const current = Math.max(choice.selectedIndex, 0);
        choice.replaceChildren(
          ...parts.map((p, i) => new Option(i + 1 + " / " + parts.length + " · " + p.height + " px", String(i))),
        );
        choice.selectedIndex = Math.min(current, parts.length - 1);
        const conflicts = parts.slice(1).filter((p) => {
          const y = p.bbox.minY;
          return visible({ ...p.bbox, maxY: y }).some((t) => {
            if (t.type !== "text" && t.type !== "note") return false;
            const b = itemBBox(t);
            return b.minY < y && b.maxY > y;
          });
        }).length;
        if (conflicts)
          cutWarning =
            conflicts +
            " cut" +
            (conflicts === 1 ? " touches" : "s touch") +
            " text. Adjust the dashed lines or increase slice height.";
        previewCut();
        const total = parts.reduce((n, p) => n + p.height, 0);
        const bad = referencedAssets(reel.art).some((name) => assets.isMissing(name));
        status.textContent = !ready
          ? "Loading artwork…"
          : bad
            ? "Missing pictures. Restore them before exporting."
            : width.value +
              " × " +
              total +
              " px · " +
              (parts.length > 1 ? parts.length + " numbered PNGs. Dashed cuts stay out of the files." : "One PNG");
        save.textContent = parts.length > 1 ? "Export ZIP" : "Export PNG";
        save.disabled = !ready || bad;
      } catch (e) {
        cuts.hidden = true;
        status.textContent = (e as Error).message;
      }
      paint();
      readability();
    }
    function changeReel() {
      stop();
      area.scrollTop = 0;
      overrides.length = 0;
      reel = scope.value ? episode(board, scope.value) : all;
      visible = readerIndex(reel.art, reel.bounds);
      texts = reel.art.filter((i) => i.type === "text" || i.type === "note");
      check();
    }
    scope.onchange = changeReel;
    length.oninput =
      width.onchange =
      slice.onchange =
        () => {
          overrides.length = 0;
          check();
        };
    save.onclick = async () => {
      if (busy) {
        cancelled = true;
        return;
      }
      stop();
      cancelled = false;
      busy = true;
      const controls = root.querySelectorAll<HTMLButtonElement | HTMLSelectElement | HTMLInputElement>(
        "section button,section select,section input",
      );
      controls.forEach((b) => (b.disabled = b !== save));
      save.textContent = "Cancel export";
      try {
        const files: Uint8Array[] = [];
        let size = 0;
        for (const part of plan) {
          if (cancelled || !alive()) return;
          status.textContent = "Drawing " + (files.length + 1) + " of " + plan.length + "…";
          await new Promise((r) => setTimeout(r, 16));
          const items = visible(part.bbox);
          const png = await canvasBytes(
            rasterize(d.renderer, items, part.bbox, part.width, part.height, paper),
            "image/png",
          );
          size += png.length;
          if (size > (platform.mobile ? 48 : 96) * 1024 * 1024) throw Error("Try a narrower strip or export one panel.");
          files.push(png);
        }
        if (cancelled || !alive()) return;
        save.disabled = true;
        const name = scope.value ? "Whitey panel " + scope.selectedIndex : "Whitey episode";
        const saved =
          files.length === 1
            ? await platform.saveExportFile(name + ".png", files[0], "png")
            : await platform.saveExportFile(name + ".zip", packSlices(files), "zip");
        if (saved) ui.toast("Saved " + saved);
      } catch (e) {
        ui.toast((e as Error).message || "Try a smaller export.");
      } finally {
        busy = false;
        if (alive()) {
          controls.forEach((b) => (b.disabled = false));
          check();
          if (cancelled) status.textContent = "Export cancelled.";
        }
      }
    };
    phone.oninput(new Event("input"));
    changeReel();
    void Promise.all([assets.whenLoaded(referencedAssets(all.art)), d.fonts?.whenReady(all.art)])
      .then(() => {
        if (alive()) {
          ready = true;
          navigator();
          check();
        }
      })
      .catch(() => {
        status.textContent = "Some artwork could not be loaded.";
      });
  });
}
