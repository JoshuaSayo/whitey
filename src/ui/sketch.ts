import { rig, camera, project } from "../model/rig";
import { type Figure, type Finish } from "../model/pose";
import { type PoseItem } from "../model/types";
import { LOGO, ICONS } from "./icons";
import type { StudioDeps } from "./export";

export function setupSketch(d: StudioDeps, open: () => void) {
  const ed = d.editor,
    el = document.createElement("aside");
  el.className = "start-sketch";
  el.innerHTML = `<button>${LOGO} Draw with Whitey</button><button aria-label="Dismiss sketch shortcut">${ICONS.close}</button>`;
  const [go, hide] = el.querySelectorAll("button");
  go.onclick = open;
  let muted = false;
  hide.onclick = () => {
    muted = true;
    update();
  };
  function update() {
    el.hidden = muted || ed.readOnly || ed.presenting || ed.items.length > 0;
  }
  document.body.append(el);
  ed.onChange((k) => {
    if (k.has("items") || k.has("load") || k.has("selection") || k.has("access")) update();
  });
  update();
}

const hints: Record<Figure, [string, string][]> = {
  hand: [
    [
      "Start with the palm",
      "Draw a soft box for the palm. Add a loose line from the top edge to each fingertip, then one for the thumb.",
    ],
    ["Give the fingers width", "Draw narrow tubes around those lines. Try a small circle where each finger bends."],
    [
      "Find the outside edge",
      "Follow the outer curve from wrist to thumb. Round the tips. Skip any lines hidden behind another finger.",
    ],
    ["See your own hand", "The guide is hidden. Notice one curve you like. Go back to compare, or finish and keep drawing."],
  ],
  body: [
    [
      "Find the movement",
      "Draw one loose line from the head to the hips. Add the shoulder and hip lines. A stick figure is enough.",
    ],
    [
      "Build the big shapes",
      "Sketch an oval for the head, an egg for the chest and a tilted box for the hips. Join the joints with tubes.",
    ],
    [
      "Find the silhouette",
      "Follow one side of the figure from shoulder to foot. Round the joints and skip the tiny details.",
    ],
    [
      "See your own figure",
      "The guide is hidden. Look at the balance of the pose. Go back to compare, or finish and keep drawing.",
    ],
  ],
};
const steps: Finish[] = ["gesture", "forms", "ink", "ink"];
export function lessonPose(it: PoseItem, index: number): PoseItem {
  return {
    ...it,
    locked: true,
    hidden: index === 3 ? true : undefined,
    pose: { ...it.pose, finish: steps[index], opacity: [78, 60, 76, 76][index], include: false },
  };
}
const active = new WeakMap<StudioDeps["editor"], () => void>();
export function endLesson(d: StudioDeps) {
  active.get(d.editor)?.();
}
export function startLesson(d: StudioDeps, it: PoseItem) {
  endLesson(d);
  const ed = d.editor,
    root = document.createElement("aside");
  root.className = "sketch-guide";
  root.setAttribute("aria-label", "Guided sketch");
  root.innerHTML = `<div class="sketch-title">${LOGO}<strong></strong><button aria-label="Minimize lesson">−</button><button aria-label="Close lesson">${ICONS.close}</button></div>
 <p aria-live="polite"></p><label class="sketch-fade"><input type="checkbox">Fade as I draw</label><footer><span></span><button class="again">Show me</button><button>Back</button><button class="advance"></button></footer>`;
  const [minimize, close, again, back, next] = root.querySelectorAll("button");
  const fade = root.querySelector("input")!;
  fade.onchange = () => ed.fadeReference(fade.checked ? it.id : undefined);
  let index = 0;
  // The example is a temporary overlay. It never touches the board or its undo history.
  let demo: SVGSVGElement | undefined,
    timeout = 0;
  function stop() {
    demo?.remove();
    demo = undefined;
    clearTimeout(timeout);
    document.removeEventListener("pointerdown", stop, true);
  }
  function show() {
    stop();
    const item = ed.items.find((i) => i.id === it.id);
    if (!item || item.type !== "pose" || index !== 0) return;
    const model = rig(item.pose),
      c = camera(model, item.pose);
    const points = item.pose.kind === "body" ? [model.bones[1][1], model.bones[0][1], model.bones[0][0]] : model.guides[0];
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    demo = svg;
    svg.classList.add("first-line");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("viewBox", "0 0 1 1");
    svg.setAttribute("preserveAspectRatio", "none");
    const { x, y, zoom } = ed.view;
    Object.assign(svg.style, {
      left: (item.x - x) * zoom + "px",
      top: (item.y - y) * zoom + "px",
      width: item.w * zoom + "px",
      height: item.h * zoom + "px",
      transform: "rotate(" + (item.rot ?? 0) + "rad) scale(" + (item.flipX ? -1 : 1) + "," + (item.flipY ? -1 : 1) + ")",
    });
    const line = document.createElementNS(svg.namespaceURI, "path");
    line.setAttribute("pathLength", "1");
    line.setAttribute(
      "d",
      points
        .map((v, i) => {
          const [x, y] = project(c, v);
          return (i ? "L" : "M") + x + " " + y;
        })
        .join(" "),
    );
    svg.append(line);
    document.body.append(svg);
    timeout = window.setTimeout(stop, 3800);
    document.addEventListener("pointerdown", stop, true);
  }
  again.onclick = show;
  function describe() {
    fade.parentElement!.hidden = index === 3;
    if (fade.checked) ed.fadeReference(index === 3 ? undefined : it.id);
    const [title, copy] = hints[it.pose.kind][index];
    root.querySelector("strong")!.textContent = title;
    root.querySelector("p")!.textContent = copy;
    root.querySelector("footer span")!.textContent = "Step " + (index + 1) + " of 4";
    next.textContent = index === 3 ? "Finish" : index === 2 ? "Hide guide" : "Next";
    back.hidden = !index;
    again.hidden = !!index;
    if (!index)
      queueMicrotask(() => {
        if (root.isConnected) show();
      });
    else stop();
  }
  function finish() {
    stop();
    off();
    if (ed.fade?.id === it.id) ed.fadeReference();
    root.remove();
    active.delete(ed);
  }
  const off = ed.onChange((k) => {
    if (k.has("load") || ed.readOnly || ed.presenting) return finish();
    if (k.has("view")) stop();
    if (!k.has("items")) return;
    const current = ed.items.find((i) => i.id === it.id);
    if (current?.type !== "pose" || !current.locked || current.pose.kind !== it.pose.kind) return finish();
    const n = current.hidden ? 3 : steps.indexOf(current.pose.finish);
    if (n === -1) return finish();
    if (n !== index) {
      index = n;
      describe();
    }
  });
  active.set(ed, finish);
  minimize.innerHTML = "−";
  minimize.onclick = () => {
    const mini = root.classList.toggle("small");
    minimize.textContent = mini ? "+" : "−";
    minimize.setAttribute("aria-label", mini ? "Expand lesson" : "Minimize lesson");
  };
  close.onclick = finish;
  function step(n: number) {
    if (n === 4) {
      finish();
      d.ui.toast("Sketch complete. Reopen the guide in Draw with Whitey.");
      return;
    }
    if (ed.inTransient) return;
    ed.commit(
      ed.items.map((i) => (i.id === it.id && i.type === "pose" ? lessonPose(i, n) : i)),
      "Sketch step " + (n + 1),
    );
  }
  back.onclick = () => step(index - 1);
  next.onclick = () => step(index + 1);
  document.body.append(root);
  describe();
}
