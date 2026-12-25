import type { Editor } from "../editor/editor";
import { itemBBox, isPickable } from "../model/geometry";
import { asShape, inkOutline, type OutlineKind } from "../model/ink-shape";
import { canLabel, fitShapeLabel } from "../model/shape-label";
import type { Item, ShapeItem } from "../model/types";
import type { Renderer } from "../render/renderer";
import { ICONS } from "./icons";
import type { WhiteyUI } from "./ui";
import "./diagram.css";

function preview(canvas:HTMLCanvasElement, renderer:Renderer, item:Item) {
  const ctx=canvas.getContext("2d")!;
  const b=itemBBox(item);
  const zoom=Math.min((canvas.width-42)/Math.max(1,b.maxX-b.minX),
    (canvas.height-36)/Math.max(1,b.maxY-b.minY),6);
  ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.save();
  ctx.translate(canvas.width/2,canvas.height/2);
  ctx.scale(zoom,zoom);
  ctx.translate(-(b.minX+b.maxX)/2,-(b.minY+b.maxY)/2);
  renderer.drawItemsAt(ctx,[item],zoom);
  ctx.restore();
}

function current(ed:Editor,item:Item) {
  return !ed.readOnly && !ed.inTransient && !ed.presenting && ed.items.includes(item) && isPickable(item);
}

export function editShapeLabel(ui:WhiteyUI, ed:Editor, renderer:Renderer, shape:ShapeItem) {
  if (!canLabel(shape) || !current(ed,shape)) return;
  ui.closePopover();
  ui.openDialog((root,close)=>{
    root.classList.add("diagram-dialog","shape-label");
    root.innerHTML = `<h2>${ICONS[shape.kind === "free" ? "diamond" : shape.kind]} Edit label</h2>
      <canvas width="760" height="242" aria-label="Shape preview"></canvas>
      <textarea autofocus rows="3" maxlength="240" aria-label="Shape label" placeholder="Give this step a name"></textarea>
      <div class="actions"><small></small><button class="secondary">Cancel</button>
        <button class="primary">Save label</button></div>`;
    const input=root.querySelector("textarea")!;
    const save=root.querySelector<HTMLButtonElement>(".primary")!;
    input.value=shape.label ?? "";
    const redraw=()=>{
      const next=fitShapeLabel(shape,input.value);
      preview(root.querySelector("canvas")!, renderer, next);
      root.querySelector("small")!.textContent=input.value.length+" / 240";
    };
    input.oninput=redraw;
    input.onkeydown=e=>{
      if (e.key==="Enter" && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        save.click();
      }
    };
    root.querySelector("button")!.onclick=close;
    save.onclick=()=>{
      close();
      if (!current(ed,shape)) return ui.toast("The board changed. Select the shape again.",2800);
      if (input.value.trim()===(shape.label ?? "")) return;
      const next=fitShapeLabel(shape,input.value);
      ed.commit(ed.items.map(it=>it===shape?next:it),"Edit shape label",[shape.id]);
    };
    redraw();
    input.select();
  });
}

const options = [["rect","Box"],["ellipse","Ellipse"],["triangle","Triangle"],["diamond","Diamond"]] as const;

export function cleanOutline(ui:WhiteyUI, ed:Editor, renderer:Renderer) {
  const outline=inkOutline(ed.selectedItems());
  if (!outline) return ui.toast("Select one outline. Writing inside it can stay.",3200);
  const {stroke,guess}=outline;
  const before=ed.items;
  ui.closePopover();
  ui.openDialog((root,close)=>{
    root.classList.add("diagram-dialog","ink-shape");
    root.innerHTML=`<h2>${ICONS.straighten} Turn into shape</h2>
      <div class="shape-pair"><canvas width="360" height="238" aria-label="Original ink"></canvas>
      ${ICONS.right}<canvas width="360" height="238" aria-label="Shape preview"></canvas></div>
      <div class="outline-options" role="group" aria-label="Choose a shape"></div>
      <p>${guess ? "Only the outline changes. Undo restores the original ink." : "Choose a shape to preview it. Your ink stays until you apply."}</p>
      <div class="actions"><button class="secondary">Cancel</button><button class="primary" disabled>Apply</button></div>`;
    const [original,after]=root.querySelectorAll("canvas");
    preview(original,renderer,stroke);
    preview(after,renderer,stroke);
    const controls=root.querySelector(".outline-options")!;
    const apply=root.querySelector<HTMLButtonElement>(".primary")!;
    let value:ShapeItem | undefined;
    function pick(kind:OutlineKind) {
      for(const btn of controls.querySelectorAll("button"))btn.setAttribute("aria-pressed",String(btn.dataset.kind===kind));
      value=ed.inHand(asShape(stroke,kind));
      preview(after,renderer,value);
      apply.disabled=false;
    }
    for(const [kind,name] of options) {
      const btn=document.createElement("button");
      btn.innerHTML=ICONS[kind]+name;
      btn.dataset.kind=kind;
      btn.onclick=()=>pick(kind);
      controls.append(btn);
    }
    if (guess) pick(guess);
    root.querySelector<HTMLButtonElement>(".secondary")!.onclick=close;
    apply.onclick=()=>{
      close();
      const next=value;
      if (!next || before!==ed.items || !current(ed,stroke) || !ed.selection.has(stroke.id))
        return ui.toast("Select the outline again.",2500);
      ed.commit(before.map(it=>it===stroke?next:it),"Turn into shape",[stroke.id]);
    };
  });
}
