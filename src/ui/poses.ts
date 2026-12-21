import {
  attachHand,
  gripAmount,
  clamp,
  controls,
  makePose,
  presets,
  poseName,
  type Pose,
  type Figure,
  type Finish,
  type Joint,
} from "../model/pose";
import { handSettings, lampSettings, bodySettings, gripControl, zoomHand, type Target } from "./handControls";
import { pull, project, type Camera } from "../model/rig";
import {
  constrain,
  interaction,
  interactions,
  limbNames,
  mirrorLimb,
  plantFeet,
  poseWarnings,
  shapeHand,
  togglePin,
  type Interaction,
  type Limb,
  type Pins,
} from "../model/posing";
import { type PoseItem } from "../model/types";
import { newId } from "../model/ids";
import { captureInPanel, isPanel, panelBox } from "../model/masks";
import { serializeClip } from "../model/paste";
import { shelf } from "../platform/comics";
import { paintPose } from "../render/pose";
import { destination } from "./lettering";
import { ICONS, LOGO } from "./icons";
import { endLesson, lessonPose, startLesson } from "./sketch";
import type { StudioDeps } from "./export";
import "./poses.css";
export { setupSketch } from "./sketch";

const gallery = new Map<string, string>();
function paintPair(canvas: HTMLCanvasElement, scene: Interaction, size: number) {
  const temp = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  for (const { pose, x, y, w } of interaction(scene)) {
    paintPose(temp, pose, Math.round(size * w), size < 200);
    ctx.drawImage(temp, x * size, y * size, w * size, w * size);
  }
  temp.width = 0;
}
function preview(p: Pose, small = false) {
  const c = document.createElement("canvas");
  paintPose(c, { ...p, opacity: 100 }, small ? 132 : 250, true);
  const image = c.toDataURL();
  c.width = 0;
  return image;
}
function chip(parent: Element, label: string, action: () => void, on?: boolean) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = label;
  b.onclick = action;
  if (on !== undefined) b.setAttribute("aria-pressed", String(on));
  parent.append(b);
  return b;
}
type Page = "Pose" | "Shape" | "Light" | "Hands" | "Camera" | "Trace";
const cameras: [string, number, number][] = [
  ["Front", 0, 0],
  ["Side", 90, 0],
  ["Back", 180, 0],
  ["Above", 0, 68],
  ["Below", 0, -65],
];
const finishes: [Finish, string][] = [
  ["clay", "Shaded"],
  ["ink", "Outline"],
  ["forms", "Shapes"],
  ["gesture", "Skeleton"],
];
export function openPoses(d: StudioDeps, library: () => void, id?: string) {
  const { editor: ed, ui } = d;
  if (ed.readOnly || ed.presenting || ed.inTransient) return;
  const source = ed.items;
  const existing = source.filter((it): it is PoseItem => it.type === "pose");
  let original = existing.find((i) => i.id === id);
  let p = original?.pose ?? makePose();
  let locked = !!original?.locked,
    hidden = !!original?.hidden;
  let group = controls[p.kind][0].id,
    page: Page = "Pose",
    preset = original ? -1 : 0;
  ui.openDialog((root, close) => {
    root.classList.add("pose-editor");
    root.innerHTML = `<header><h2>${LOGO} Draw with Whitey</h2>
    <select aria-label="On this board" class="on-board"><option value="">New reference</option></select>
    <button class="my-poses">My Stuff</button><button class="cancel-pose" aria-label="Close pose editor">${ICONS.close}</button></header>
   <div class="pose-layout">
    <section class="pose-left">
      <div class="pose-top"><div class="pose-kind"></div><button class="back-body" hidden>Cancel hand</button>
        <button class="pose-undo" aria-label="Undo pose" title="Undo pose (Ctrl+Z)">${ICONS.undo}</button>
        <button class="pose-redo" aria-label="Redo pose" title="Redo pose (Ctrl+Shift+Z)">${ICONS.redo}</button>
        <button class="mirror" aria-pressed="false"></button></div>
      <div class="pose-scene">
        <div class="pose-stage" tabindex="0" role="group" aria-label="3D pose view. Arrow keys rotate the camera. Drag a dot to pose."><canvas></canvas><div class="pins"></div></div>
        <div class="view-actions"><button aria-label="Toggle joint handles" class="show-pins" aria-pressed="true">${ICONS.pose}</button>
        <button class="pan-pose" aria-label="Pan camera" aria-pressed="false">Pan</button><button class="reset-view">Fit</button></div>
        <small class="gesture-hint">Drag a dot to pose · Drag the background to turn</small>
      </div>
      <div class="pose-strip">
        <button aria-label="Previous poses">‹</button>
        <div class="pose-presets" aria-label="Starter poses"></div>
        <button aria-label="Next poses">›</button>
      </div>
    </section>
    <section class="pose-right">
      <div class="pose-pair" hidden><strong></strong><p>Place both guides together. Select either figure on the board to adjust its pose.</p><button>Back to one figure</button></div>
      <div class="learn"><strong>First time drawing?</strong><p>Start with simple shapes. Whitey will guide you, one step at a time.</p>
      <button class="guided">${ICONS.pen} Guided sketch</button></div>
      <nav aria-label="Pose options"></nav><small class="pose-warning" role="status" hidden></small><div class="pose-options"></div>
      <details class="keep-pose"><summary>Save to My Stuff</summary>
        <input aria-label="Pose name" maxlength="64" placeholder="Pose name"><button>Save pose</button><small role="status"></small>
      </details>
    </section>
   </div>
   <footer><button class="reset-pose" title="Keep hand shape, camera and lighting">Reset pose</button><span class="pose-note"></span><button class="primary place-pose"></button></footer>`;
    const find = <T extends HTMLElement = HTMLButtonElement>(s: string) => root.querySelector<T>(s)!;
    const stage = find<HTMLDivElement>(".pose-stage"),
      canvas = find<HTMLCanvasElement>("canvas"),
      pins = find(".pins");
    const options = find<HTMLDivElement>(".pose-options"),
      nav = find("nav"),
      galleryBox = find(".pose-presets");
    const add = find(".place-pose"),
      onBoard = find<HTMLSelectElement>(".on-board");
    const flip = find(".mirror"),
      show = find(".show-pins"),
      pan = find(".pan-pose");
    let parent: Pose | undefined,
      target: Target = "right",
      shape = "Mix shapes",
      mode: "Drag" | "Slide" | "Ring" = "Drag";
    let chosen = -1,
      axis = "",
      angle = 0,
      center: [number, number] = [0, 0];
    let dots = true,
      moving = false,
      canvasFrame = 0,
      settle = 0;
    let view: ReturnType<typeof paintPose> | undefined;
    // Keep the same target under a pen across the preview and full-resolution passes.
    const handles: HTMLElement[] = [];
    let anchors: Pins = {},
      limit = "",
      pair: Interaction | undefined;
    const undo = find(".pose-undo"),
      redo = find(".pose-redo");
    const snapshot = () => ({ p, locked, hidden, preset, anchors, pair });
    type Snapshot = ReturnType<typeof snapshot>;
    const fresh = () => ({ past: [] as Snapshot[], future: [] as Snapshot[], current: snapshot(), batch: -1 });
    let history = fresh(),
      outer = history,
      batch = 0,
      wheelTime = -Infinity;
    // Group successive input events from a single slider, drag, pinch or light move.
    root.addEventListener(
      "pointerdown",
      (e) => {
        if (e.isPrimary) batch++;
      },
      true,
    );
    root.addEventListener("click", () => batch++, true);
    root.addEventListener(
      "keydown",
      (e) => {
        if (!e.repeat) batch++;
        if (e.target instanceof HTMLInputElement && e.target.type === "text") return;
        const key = e.key.toLowerCase();
        if (!(e.ctrlKey || e.metaKey) || (key !== "z" && key !== "y")) return;
        e.preventDefault();
        e.stopPropagation();
        step(key === "y" || e.shiftKey);
      },
      true,
    );
    function record() {
      const before = history.current;
      if (
        p !== before.p ||
        locked !== before.locked ||
        hidden !== before.hidden ||
        anchors !== before.anchors ||
        pair !== before.pair
      ) {
        if (history.batch !== batch) {
          history.past.push(before);
          if (history.past.length > 100) history.past.shift();
        }
        history.batch = batch;
        history.future.length = 0;
        history.current = snapshot();
      }
      undo.disabled = !history.past.length;
      redo.disabled = !history.future.length;
      const warning = find(".pose-warning");
      const message = pair ? "" : limit || poseWarnings(p).join(" ");
      if (warning.textContent !== message) warning.textContent = message;
      warning.hidden = !message;
    }
    function step(forward: boolean) {
      const after = (forward ? history.future : history.past).pop();
      if (!after) return;
      (forward ? history.past : history.future).push(history.current);
      const reset = after.p.kind !== p.kind || after.pair !== pair;
      history.current = after;
      history.batch = -1;
      ({ p, locked, hidden, preset, anchors, pair } = after);
      limit = "";
      refresh(!reset);
    }
    undo.onclick = () => step(false);
    redo.onclick = () => step(true);
    function edit(next: Pose) {
      limit = "";
      if (p.kind === "hand") p = shapeHand(next, p);
      else {
        const result = constrain(p, next, anchors);
        p = result.pose;
        limit = result.limit ?? "";
      }
      preset = -1;
    }
    const ring = document.createElement("span");
    ring.className = "joint-ring";
    function draw(fast = false, fixed?: Camera) {
      record();
      cancelAnimationFrame(canvasFrame);
      canvasFrame = requestAnimationFrame(() => {
        if (!root.isConnected || !ui.dialog.open) return;
        const size = fast
          ? 320
          : Math.max(420, Math.min(1040, Math.round(stage.clientWidth * Math.min(2, devicePixelRatio || 1.5))));
        if (pair) {
          paintPair(canvas, pair, size);
          view = undefined;
          canvas.style.opacity = "1";
          return;
        }
        view = paintPose(
          canvas,
          p,
          size,
          fast,
          fixed,
          chosen >= 0 && page === "Pose" && dots ? group : undefined,
          view,
        );
        canvas.style.opacity = String(page === "Trace" ? p.opacity / 100 : 1);
        const visible = dots && !moving && page === "Pose";
        const count = visible ? view.model.handles.length : 0;
        while (handles.length > count) handles.pop()!.remove();
        if (!visible || mode !== "Ring" || chosen < 0 || chosen >= count) ring.remove();
        for (let index = 0; index < count; index++) {
          const h = view.model.handles[index];
          const [x, y] = project(view.cam, h.at);
          let b = handles[index];
          if (!b) {
            b = document.createElement("i");
            b.dataset.index = String(index);
            handles.push(b);
            pins.append(b);
          }
          b.title = h.label;
          b.classList.toggle("pinned", !!anchors[h.group as Limb] && (h.label === "Wrist" || h.label === "Ankle"));
          b.classList.toggle("active", group === h.group);
          b.classList.toggle("picked", index === chosen);
          b.style.left = x * 100 + "%";
          b.style.top = y * 100 + "%";
          if (index === chosen && mode === "Ring") {
            ring.style.left = b.style.left;
            ring.style.top = b.style.top;
            ring.style.transform = "translate(-50%,-50%) rotate(" + p.joints[axis] + "deg)";
            if (!ring.isConnected) pins.append(ring);
          }
        }
      });
      clearTimeout(settle);
      if (fast && !fixed) settle = window.setTimeout(() => draw(), 180);
    }
    const sync = () => {
      const values: Record<string, number> = {
        yaw: p.yaw,
        pitch: p.pitch,
        perspective: p.perspective,
        zoom: p.zoom,
        opacity: p.opacity,
        ...p.joints,
        ...p.detail,
        ...(p.kind === "hand" ? { grip: gripAmount(p) } : {}),
      };
      for (const el of options.querySelectorAll<HTMLInputElement>("input[data-key]")) {
        const value = String(Math.round(values[el.dataset.key!]));
        if (el.value !== value) el.value = value;
        const output = value + el.dataset.unit;
        if (el.nextElementSibling!.textContent !== output) el.nextElementSibling!.textContent = output;
      }
      for (const el of root.querySelectorAll<HTMLElement>("[data-preset]"))
        el.ariaPressed = String(!pair && Number(el.dataset.preset) === preset);
      for (const el of root.querySelectorAll<HTMLElement>("[data-pair]"))
        el.ariaPressed = String(pair?.title === el.dataset.pair);
      find(".pose-note").textContent = pair
        ? "Two editable guides"
        : parent
          ? "Editing " + (target === "both" ? "both hands" : target + " hand")
          : hidden
            ? "Hidden on board"
            : p.include
              ? "Included in exports"
              : "Guide only · hidden in exports";
    };
    function slider(item: Joint, value: number, unit: string, change: (a: number) => void) {
      const label = document.createElement("label");
      label.className = "pose-slider";
      const range = document.createElement("input"),
        out = document.createElement("output");
      range.type = "range";
      range.min = String(item.min);
      range.max = String(item.max);
      range.value = String(Math.round(value));
      range.setAttribute("aria-label", item.title);
      range.dataset.key = item.key;
      range.dataset.unit = unit;
      out.textContent = range.value + unit;
      range.oninput = () => {
        out.textContent = range.value + unit;
        change(+range.value);
        sync();
        draw(true);
      };
      range.onchange = () => draw();
      label.append(item.title, range, out);
      options.append(label);
    }
    function pick<T extends string>(name: string, values: [T, string][], active: T, choose: (v: T) => void) {
      const select = document.createElement("select");
      select.setAttribute("aria-label", name);
      for (const [key, label] of values) select.add(new Option(label, key));
      select.value = active;
      select.onchange = () => choose(select.value as T);
      options.append(select);
    }
    function check(title: string, value: boolean, fn: (v: boolean) => void) {
      const label = document.createElement("label"),
        el = document.createElement("input");
      label.className = "trace-toggle";
      el.type = "checkbox";
      el.checked = value;
      el.onchange = () => {
        fn(el.checked);
        sync();
        draw();
      };
      label.append(el, title);
      options.append(label);
    }
    const panel = {
      options,
      pick,
      check,
      slider,
      pose: () => p,
      set: (next: Pose, rebuild = false) => {
        if (next.joints !== p.joints) edit(next);
        else {
          p = next;
          preset = -1;
        }
        if (rebuild) settings();
        sync();
        draw(!rebuild);
      },
    };
    function finishHand(apply: boolean) {
      if (!parent) return;
      p = apply ? attachHand(parent, target, p) : parent;
      parent = undefined;
      history = outer;
      page = "Hands";
      preset = apply ? -1 : history.current.preset;
      refresh();
    }
    find(".back-body").onclick = () => finishHand(false);
    function settings() {
      options.replaceChildren();
      for (const el of nav.querySelectorAll("button")) el.ariaPressed = String(el.textContent === page);
      find(".gesture-hint").textContent =
        page !== "Pose" || moving
          ? moving
            ? "Drag to pan · Fit to center"
            : "Drag to turn · Pinch or scroll to zoom"
          : mode === "Ring"
            ? "Pick a joint, then drag around its ring"
            : mode === "Slide"
              ? "Drag a dot sideways to bend the joint"
              : "Drag a dot to pose · Drag the background to turn";
      if (page === "Shape") {
        handSettings(panel, shape, (v) => {
          shape = v;
          settings();
        });
      } else if (page === "Hands") {
        bodySettings(
          panel,
          target,
          (v) => {
            target = v;
            settings();
          },
          () => {
            parent = p;
            p = zoomHand(parent, target);
            outer = history;
            page = "Pose";
            preset = -1;
            history = fresh();
            refresh();
          },
          existing,
        );
      } else if (page === "Light") {
        lampSettings(panel);
      } else if (page === "Pose") {
        const modes = document.createElement("div");
        modes.className = "camera-angles";
        options.append(modes);
        for (const label of ["Drag", "Slide", "Ring"] as const)
          chip(
            modes,
            label,
            () => {
              mode = label;
              dots = true;
              moving = false;
              show.ariaPressed = "true";
              pan.ariaPressed = "false";
              if (chosen < 0 && view) {
                chosen = view.model.handles.findIndex((h) => h.group === group);
                if (chosen < 0) {
                  group = controls[p.kind][0].id;
                  chosen = 0;
                }
                axis = view.model.handles[chosen].keys[0];
              }
              settings();
              draw();
            },
            label === mode,
          );
        if (p.kind === "hand") gripControl(panel);
        const groups = controls[p.kind],
          g = groups.find((g) => g.id === group) ?? groups[0];
        pick(
          "Body part",
          groups.map((g) => [g.id, g.title]),
          g.id,
          (v) => {
            group = v;
            chosen = view?.model.handles.findIndex((h) => h.group === v) ?? -1;
            axis = view?.model.handles[chosen]?.keys[0] ?? "";
            settings();
            draw();
          },
        );
        if (mode === "Ring" && chosen >= 0)
          pick(
            "Ring angle",
            g.controls.map((c) => [c.key, c.title]),
            axis,
            (key) => {
              axis = key;
              draw();
            },
          );
        for (const j of g.controls) {
          if (j.key.endsWith("Grip") && p.hands?.[group.startsWith("left") ? "left" : "right"]) {
            const n = document.createElement("small");
            n.textContent = "Edit the linked fingers under Hands.";
            options.append(n);
            continue;
          }
          slider(j, p.joints[j.key], g.id === "size" || j.key.endsWith("Grip") ? "%" : "°", (val) => {
            edit({ ...p, joints: { ...p.joints, [j.key]: val } });
          });
        }
        const actions = document.createElement("div");
        actions.className = "camera-angles";
        options.append(actions);
        chip(actions, "Reset joint", () => {
          const joints = { ...p.joints };
          for (const j of g.controls) joints[j.key] = j.initial;
          panel.set({ ...p, joints }, true);
        });
        if (p.kind === "body") {
          const limb = group.replace("Hand", "Arm") as Limb;
          if (limb in limbNames) {
            const side = limb.startsWith("right") ? "right" : "left";
            const to = side === "right" ? "left" : "right";
            const word = limb.endsWith("Arm") ? "arm" : "leg";
            const copy = chip(actions, "Mirror to " + to, () => {
              const dest = (to + (word === "arm" ? "Arm" : "Leg")) as Limb;
              if (anchors[dest]) anchors = togglePin(p, anchors, dest);
              panel.set(mirrorLimb(p, limb), true);
            });
            copy.title = "Copy the " + side + " " + word + " and release the opposite pin";
            copy.setAttribute("aria-label", "Mirror " + side + " " + word + " to " + to);
          }
          const hold = document.createElement("div");
          hold.className = "pose-hold";
          hold.innerHTML = "<strong>Hold in place</strong>";
          chip(hold, "Plant feet", () => {
            const planted = plantFeet(p, anchors);
            p = planted.pose;
            anchors = planted.pins;
            limit = "";
            preset = -1;
            settings();
            draw();
          }).title = "Level both soles and pin the feet";
          for (const key of Object.keys(limbNames) as Limb[]) {
            const name = limbNames[key];
            const pin = chip(
              hold,
              name[0].toUpperCase() + name.slice(1),
              () => {
                anchors = togglePin(p, anchors, key);
                limit = "";
                settings();
                draw();
              },
              !!anchors[key],
            );
            pin.setAttribute("aria-label", "Pin " + name);
          }
          options.append(hold);
        }
      } else if (page === "Camera") {
        const buttons = document.createElement("div");
        buttons.className = "camera-angles";
        options.append(buttons);
        for (const [title, yaw, pitch] of cameras)
          chip(buttons, title, () => {
            p = { ...p, yaw, pitch };
            sync();
            draw();
          });
        for (const [key, title, min, max] of [
          ["yaw", "Turn", -180, 180],
          ["pitch", "Tilt", -89, 89],
          ["zoom", "Zoom", 30, 350],
          ["perspective", "Perspective", 0, 100],
        ] as const)
          slider({ key, title, min, max, initial: 0 }, p[key], min < 0 ? "°" : "%", (v) => (p = { ...p, [key]: v }));
      } else {
        pick("Reference style", finishes, p.finish, (v) => {
          p = { ...p, finish: v };
          draw();
        });
        slider(
          { key: "opacity", title: "Opacity", min: 5, max: 100, initial: 100 },
          p.opacity,
          "%",
          (v) => (p = { ...p, opacity: v }),
        );
        check(
          "Show construction lines",
          !!p.detail.showBones,
          (on) => (p = { ...p, detail: { ...p.detail, showBones: +on } }),
        );
        check("Use anatomical model", !!p.anatomical, (on) => {
          p = { ...p, anatomical: on ? true : undefined };
          updateGallery();
        });
        check("Lock for tracing", locked, (v) => (locked = v));
        check("Include in exports", p.include, (v) => (p = { ...p, include: v }));
        if (original) check("Hide on board", hidden, (v) => (hidden = v));
        const tip = document.createElement("small");
        tip.textContent = "Switching models changes the outline. Your drawing stays in place.";
        options.append(tip);
      }
      sync();
    }
    function refresh(keepSelection = false) {
      if (!keepSelection) {
        chosen = -1;
        axis = "";
        mode = "Drag";
        group = controls[p.kind][0].id;
      }
      const paired = !!pair;
      for (const el of [
        pins,
        nav,
        options,
        find(".keep-pose"),
        find(".view-actions"),
        find(".gesture-hint"),
        find(".reset-pose"),
      ])
        el.hidden = paired;
      find(".pose-pair").hidden = !paired;
      find(".pose-pair strong").textContent = pair?.title ?? "";
      stage.tabIndex = paired ? -1 : 0;
      stage.setAttribute(
        "aria-label",
        pair ? pair.title + " preview" : "3D pose view. Arrow keys rotate the camera. Drag a dot to pose.",
      );
      if ((page === "Hands" && p.kind !== "body") || (page === "Shape" && p.kind !== "hand")) page = "Pose";
      find(".back-body").hidden = !parent;
      find(".pose-kind").hidden = !!parent;
      find(".learn").hidden = !!parent || paired;
      find(".my-poses").hidden = !!parent;
      flip.hidden = !!parent || paired;
      onBoard.hidden = !!parent || !existing.length;
      nav.replaceChildren();
      for (const title of ["Pose", p.kind === "hand" ? "Shape" : "Hands", "Camera", "Light", "Trace"] as const) {
        if (parent && (title === "Trace" || title === "Light")) continue;
        chip(nav, title, () => {
          page = title;
          settings();
          find(".pose-right").scrollTop = 0;
          draw();
        });
      }
      find(".pose-right").scrollTop = 0;
      onBoard.value = original?.id ?? "";
      add.textContent = paired
        ? "Place both figures"
        : parent
          ? "Apply to figure"
          : original
            ? "Apply changes"
            : "Place reference";
      for (const el of root.querySelectorAll<HTMLElement>("[data-figure]"))
        el.ariaPressed = String(el.dataset.figure === p.kind);
      flip.textContent = p.kind === "body" ? "Mirror" : p.left ? "Left hand" : "Right hand";
      flip.ariaPressed = String(p.left);
      updateGallery();
      find<HTMLInputElement>(".keep-pose input").placeholder = poseName(p);
      settings();
      draw();
    }
    let galleryFrame = 0,
      galleryKey = "";
    find(".pose-strip > button:first-child").onclick = () => galleryBox.scrollBy({ left: -galleryBox.clientWidth });
    find(".pose-strip > button:last-child").onclick = () => galleryBox.scrollBy({ left: galleryBox.clientWidth });
    find(".pose-pair button").onclick = () => {
      pair = undefined;
      refresh();
    };
    function updateGallery() {
      const kind = p.kind,
        anatomical = p.anatomical;
      const key = kind + (anatomical ? "a" : "") + (original ? "edit" : "");
      if (galleryKey === key) return;
      galleryKey = key;
      galleryBox.replaceChildren();
      galleryBox.scrollLeft = 0;
      // Avoid doing a full skinning pass for every thumbnail on dialog open.
      // Render one new tile per frame and cache only the static preset previews.
      const queue: (() => void)[] = [];
      function thumbnail(b: HTMLElement, slug: string, render: () => string) {
        const img = document.createElement("img");
        img.alt = "";
        img.draggable = false;
        b.prepend(img);
        if (gallery.has(slug)) img.src = gallery.get(slug)!;
        else
          queue.push(() => {
            const uri = render();
            gallery.set(slug, uri);
            img.src = uri;
          });
      }
      presets[kind].forEach(({ title }, n) => {
        const b = chip(
          galleryBox,
          title,
          () => {
            const next = makePose(kind, n);
            p = {
              ...next,
              anatomical: p.anatomical,
              detail: p.detail,
              hands: p.hands,
              left: p.left,
              opacity: p.opacity,
              finish: p.finish,
              include: p.include,
            };
            preset = n;
            if (!parent) anchors = {};
            limit = "";
            if (pair) {
              pair = undefined;
              refresh();
            } else {
              settings();
              draw();
            }
          },
          n === preset,
        );
        b.dataset.preset = String(n);
        thumbnail(b, kind + n + (anatomical ? "a" : ""), () => preview({ ...makePose(kind, n), anatomical }, true));
      });
      if (kind === "body" && !original)
        for (const scene of interactions) {
          const button = chip(
            galleryBox,
            scene.title,
            () => {
              pair = scene;
              refresh();
            },
            pair === scene,
          );
          button.dataset.pair = scene.title;
          thumbnail(button, scene.title, () => {
            const c = document.createElement("canvas");
            paintPair(c, scene, 132);
            return c.toDataURL();
          });
        }
      cancelAnimationFrame(galleryFrame);
      function renderNext() {
        if (!root.isConnected || !ui.dialog.open) return;
        if (!pointers.size) queue.shift()?.();
        if (queue.length) galleryFrame = requestAnimationFrame(renderNext);
      }
      if (queue.length) galleryFrame = requestAnimationFrame(renderNext);
    }
    function reset(kind: Figure) {
      anchors = {};
      pair = undefined;
      limit = "";
      p = { ...makePose(kind), include: p.include, opacity: p.opacity, finish: p.finish };
      preset = 0;
      refresh();
    }
    existing.forEach((it, i) =>
      onBoard.add(
        new Option(i + 1 + " · " + poseName(it.pose) + (it.hidden ? " (hidden)" : it.locked ? " (locked)" : ""), it.id),
      ),
    );
    onBoard.hidden = !existing.length;
    onBoard.onchange = () => {
      original = existing.find((i) => i.id === onBoard.value);
      p = original?.pose ?? makePose();
      locked = !!original?.locked;
      hidden = !!original?.hidden;
      page = hidden || locked ? "Trace" : "Pose";
      preset = original ? -1 : 0;
      anchors = {};
      limit = "";
      pair = undefined;
      history = fresh();
      refresh();
    };
    for (const kind of ["hand", "body"] as const) {
      const b = chip(find(".pose-kind"), kind === "hand" ? "Hand" : "Full body", () => {
        if (p.kind !== kind) reset(kind);
        else if (pair) {
          pair = undefined;
          refresh();
        }
      });
      b.dataset.figure = kind;
    }
    flip.onclick = () => {
      p = { ...p, left: !p.left };
      if (p.kind === "body") {
        const mirrored: Pins = {};
        for (const key of Object.keys(anchors) as Limb[]) {
          const pin = anchors[key]!;
          mirrored[key] = { ...pin, at: [-pin.at[0], pin.at[1], pin.at[2]] };
        }
        anchors = mirrored;
      }
      flip.ariaPressed = String(p.left);
      if (p.kind === "hand") flip.textContent = p.left ? "Left hand" : "Right hand";
      draw();
    };
    flip.title = "Mirror the figure or switch hands";
    find(".reset-pose").onclick = () => {
      if (!parent) anchors = {};
      limit = "";
      const fresh = makePose(p.kind);
      p = { ...p, joints: fresh.joints };
      preset = 0;
      refresh();
    };
    find(".reset-view").onclick = () => {
      p = { ...p, panX: 0, panY: 0, zoom: 100 };
      sync();
      draw();
    };
    show.onclick = () => {
      dots = page === "Pose" ? !dots : true;
      page = "Pose";
      moving = false;
      pan.ariaPressed = "false";
      show.ariaPressed = String(dots);
      settings();
      draw();
    };
    pan.onclick = () => {
      moving = !moving;
      pan.ariaPressed = String(moving);
      settings();
      draw();
    };
    find(".cancel-pose").onclick = close;
    find(".my-poses").onclick = () => {
      close();
      library();
    };
    function create(from: Pose): PoseItem {
      const pt = destination(d);
      const side = (0.72 * Math.min(ed.viewportW, ed.viewportH)) / ed.view.zoom;
      const placed = captureInPanel(
        ed.interactionItems,
        { type: "pose", id: newId("pose"), pose: from, x: 0, y: 0, w: side, h: side } as PoseItem,
        pt,
      );
      const parent = source.find((i) => i.id === placed.panelId);
      let w = side;
      if (isPanel(parent)) {
        const box = panelBox(parent);
        w = Math.min(box.w, box.h) * 0.82;
      }
      return { ...placed, x: pt.x - w / 2, y: pt.y - w / 2, w, h: w };
    }
    function place(learn: boolean) {
      if (ed.readOnly || source !== ed.items || ed.inTransient) {
        close();
        ui.toast("The board changed. Open the pose again.");
        return;
      }
      const next: PoseItem = {
        ...(original ?? create(p)),
        pose: p,
        locked: locked ? true : undefined,
        hidden: hidden ? true : undefined,
      };
      const result = learn ? lessonPose(next, 0) : next;
      const placed: PoseItem[] = pair
        ? interaction(pair).map(({ pose, x, y, w }) => ({
            ...next,
            id: newId("pose"),
            pose,
            x: next.x + next.w * x,
            y: next.y + next.h * y,
            w: next.w * w,
            h: next.h * w,
          }))
        : [result];
      const ids = placed.map((i) => i.id);
      endLesson(d);
      const trace = !!result.locked || !!result.hidden;
      ed.setTool(trace ? "pen" : "lasso");
      ed.lassoFilter = "all";
      // New references sit beneath the user's ink. Keep parent panels behind their children.
      const floor = result.panelId ? source.findIndex((i) => i.id === result.panelId) + 1 : 0;
      const ink = source.findIndex((i, n) => n >= floor && i.panelId === result.panelId && i.type === "stroke");
      const below = ink < 0 ? source.length : ink;
      const items = original
        ? source.map((i) => (i.id === result.id ? result : i))
        : [...source.slice(0, below), ...placed, ...source.slice(below)];
      ed.commit(items, original ? "Edit pose" : pair ? "Place two figures" : "Place reference", trace ? [] : ids);
      close();
      if (learn) {
        const w = ed.viewportW,
          h = ed.viewportH;
        const wide = h <= 510 && w > h;
        const top = wide ? 52 : w < 760 ? 90 : 115,
          bottom = wide ? 45 : w < 760 ? 252 : 175;
        const room = wide ? w - 235 : w;
        const size = Math.max(102, Math.min(room - 24, h - top - bottom));
        const cx = wide ? (room + 50) / 2 : w / 2;
        const zoom = clamp(size / result.w, 0.02, 16);
        ed.setView({
          zoom,
          x: result.x + result.w / 2 - cx / zoom,
          y: result.y + result.h / 2 - (top + size / 2) / zoom,
        });
        startLesson(d, result);
      } else if (!hidden) ed.revealItems(ids);
    }
    add.onclick = () => (parent ? finishHand(true) : place(false));
    find(".guided").onclick = () => place(true);
    const save = find(".keep-pose button"),
      name = find<HTMLInputElement>(".keep-pose input"),
      status = find(".keep-pose small");
    save.onclick = async () => {
      if (save.disabled) return;
      save.disabled = true;
      try {
        const copy: PoseItem = { type: "pose", id: newId("pose"), pose: p, x: 0, y: 0, w: 460, h: 460 };
        await shelf.save({
          id: newId("asset"),
          name: name.value.trim() || poseName(p),
          folder: "Poses",
          favorite: false,
          clip: serializeClip([copy]),
          thumb: preview(p),
        });
        status.textContent = "Saved in My Stuff · Poses";
        name.value = "";
      } catch {
        status.textContent = "Couldn’t save. Check the storage on this device.";
      } finally {
        save.disabled = false;
      }
    };
    const pointers = new Map<number, [number, number]>();
    let last: [number, number] = [0, 0],
      joint = -1,
      held: Camera | undefined,
      span = 0;
    function orbit(dx: number, dy: number) {
      p = { ...p, yaw: ((((p.yaw + dx + 540) % 360) + 360) % 360) - 180, pitch: clamp(p.pitch - dy, -89, 89) };
    }
    function distance() {
      const [a, b] = [...pointers.values()];
      return Math.hypot(a[0] - b[0], a[1] - b[1]);
    }
    stage.onpointerdown = (e) => {
      if (pair || e.button !== 0 || !view || pointers.size >= 2) return;
      e.preventDefault();
      stage.setPointerCapture(e.pointerId);
      last = [e.clientX, e.clientY];
      pointers.set(e.pointerId, last);
      if (pointers.size === 2) {
        span = distance();
        held = undefined;
        joint = -1;
        return;
      }
      const rect = stage.getBoundingClientRect();
      joint = -1;
      if (page === "Pose" && dots && !moving) {
        let best = e.pointerType === "touch" ? 24 : e.pointerType === "pen" ? 16 : 13;
        view.model.handles.forEach((h, i) => {
          const [x, y] = project(view!.cam, h.at);
          const dist = Math.hypot(e.clientX - rect.left - x * rect.width, e.clientY - rect.top - y * rect.height);
          if (dist < best) {
            best = dist;
            joint = i;
          }
        });
      }
      if (page === "Pose" && dots && !moving && mode === "Ring" && chosen >= 0) {
        const ring = pins.querySelector(".joint-ring");
        if (ring) {
          const box = ring.getBoundingClientRect();
          center = [box.left + box.width / 2, box.top + box.height / 2];
          const dx = e.clientX - center[0],
            dy = e.clientY - center[1];
          const radius = (ring as HTMLElement).offsetWidth / 2;
          if (Math.abs(Math.hypot(dx, dy) - radius) < 12) {
            joint = chosen;
            angle = Math.atan2(dy, dx);
            held = view.cam;
            return;
          }
        }
      }
      if (joint !== -1) {
        chosen = joint;
        const h = view.model.handles[joint];
        group = h.group;
        axis = h.keys.find((k) => /Bend$|Elbow$|Knee$|Base$/.test(k)) ?? h.keys[0];
        angle = NaN;
        held = view.cam;
        settings();
        draw(true, held);
      }
    };
    stage.onpointermove = (e) => {
      if (!pointers.has(e.pointerId) || !view) return;
      const r = stage.getBoundingClientRect();
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
      if (pointers.size === 2) {
        const updated = distance();
        if (span > 5) p = { ...p, zoom: clamp((p.zoom * updated) / span, 30, 350) };
        span = updated;
      } else if (held && joint >= 0) {
        if (mode === "Drag") edit(pull(p, held, joint, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height));
        else {
          const j = controls[p.kind].find((g) => g.id === group)?.controls.find((j) => j.key === axis);
          if (!j) return;
          let delta = ((e.clientX - last[0]) * (j.max - j.min)) / (0.54 * r.width);
          if (mode === "Ring") {
            if (!Number.isFinite(angle)) return;
            const next = Math.atan2(e.clientY - center[1], e.clientX - center[0]);
            delta = (Math.atan2(Math.sin(next - angle), Math.cos(next - angle)) * 180) / Math.PI;
            angle = next;
          }
          edit({ ...p, joints: { ...p.joints, [axis]: clamp(p.joints[axis] + delta, j.min, j.max) } });
        }
      } else {
        const dx = (e.clientX - last[0]) / r.width,
          dy = (e.clientY - last[1]) / r.height;
        if (moving || e.shiftKey)
          p = { ...p, panX: clamp(p.panX + dx * 100, -100, 100), panY: clamp(p.panY + dy * 100, -100, 100) };
        else orbit(dx * 245, dy * 196);
      }
      last = [e.clientX, e.clientY];
      sync();
      draw(true, held);
    };
    stage.onpointerup =
      stage.onlostpointercapture =
      stage.onpointercancel =
        (e) => {
          if (!pointers.delete(e.pointerId)) return;
          joint = -1;
          held = undefined;
          if (pointers.size) last = [...pointers.values()][0];
          draw();
        };
    stage.onwheel = (e) => {
      if (pair) return;
      e.preventDefault();
      if (e.timeStamp - wheelTime > 250) batch++;
      wheelTime = e.timeStamp;
      p = { ...p, zoom: clamp(p.zoom * Math.exp(-e.deltaY * 0.0018), 30, 350) };
      sync();
      draw(true);
    };
    stage.onkeydown = (e) => {
      if (pair || !e.key.startsWith("Arrow")) return;
      e.preventDefault();
      orbit(
        e.key === "ArrowRight" ? 8 : e.key === "ArrowLeft" ? -8 : 0,
        e.key === "ArrowDown" ? 8 : e.key === "ArrowUp" ? -8 : 0,
      );
      sync();
      draw();
    };
    const observer = new ResizeObserver(() => draw());
    observer.observe(stage);
    function cleanup() {
      if (root.isConnected && ui.dialog.open) return;
      cancelAnimationFrame(canvasFrame);
      clearTimeout(settle);
      cancelAnimationFrame(galleryFrame);
      observer.disconnect();
      canvas.width = 0;
      ui.dialog.removeEventListener("close", cleanup);
    }
    ui.dialog.addEventListener("close", cleanup);
    refresh();
  });
}
