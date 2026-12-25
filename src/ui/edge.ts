import cat from "../assets/edge/cat.svg";
import fuji from "../assets/edge/fuji.svg";
import heart from "../assets/edge/heart.svg";
import flower from "../assets/edge/flower.svg";
import ramen from "../assets/edge/ramen.svg";
import type { AssetStore } from "../editor/assets";
import type { Editor } from "../editor/editor";
import { screenToWorld } from "../editor/camera";
import { toggleCheck } from "../model/checklist";
import { canTuck, isTucked, returned, stickers, tucked, type Card } from "../model/edge";
import { itemBBox } from "../model/geometry";
import { NOTE_PAPERS } from "../model/palettes";
import type { EdgeSide, EdgeSticker, ImageItem, Item, Vec } from "../model/types";
import { noteFill, type Renderer } from "../render/renderer";
import { ICONS } from "./icons";
import { sideTabsWidth } from "./tabs";
import type { WhiteyUI } from "./ui";
import "./edge.css";

const art = {cat, fuji, heart, flower, ramen};
const names = {cat:"Whitey", fuji:"Mount Fuji", heart:"Letter", flower:"Cherry blossom", ramen:"Ramen"};
const sticker = (c: Card) => c.sticker ?? (c.type === "image" ? "fuji" : "cat");
const firstLine = (c: Card) => c.type === "note" ? c.text.trim().split("\n")[0].slice(0,60) || "Sticky note" : "Picture";
const paper = (c: Card) => c.type === "note" ? noteFill(c) : "#d6e7ff";

function icon(mark: EdgeSticker) {
  const img = document.createElement("img");
  img.src = art[mark];
  img.draggable = false;
  img.alt = "";
  return img;
}

function action(label: string, run: () => void, svg = "") {
  const b = document.createElement("button");
  b.type = "button";
  b.innerHTML = svg;
  b.append(label);
  b.onclick = run;
  return b;
}

// The board owns the card. This panel only holds an ID, so edits, history,
// loading another board and deleting a layer cannot leave a detached copy.
export class EdgeNotes {
  private root = document.createElement("div");
  private rails = {left:document.createElement("div"), right:document.createElement("div")};
  private peek = document.createElement("aside");
  private tabs = new Map<string,HTMLButtonElement>();
  private current?: string;
  private displayed?: Card;
  private pinned = false;
  private held = false;
  private timer?: number;
  private launch?: {id:string; x:number; y:number};

  constructor(private ui: WhiteyUI, private ed: Editor, private renderer: Renderer, private assets: AssetStore) {
    this.root.className = "edge-notes";
    for (const side of ["left","right"] as const) {
      const rail = this.rails[side];
      rail.className = "edge-rail";
      rail.dataset.side = side;
      rail.setAttribute("role","group");
      rail.setAttribute("aria-label",side === "left" ? "Left edge stickers" : "Right edge stickers");
      this.root.append(rail);
    }
    this.peek.className = "edge-peek";
    this.peek.hidden = true;
    this.peek.setAttribute("aria-label","Tucked reference");
    this.peek.onpointerenter = () => clearTimeout(this.timer);
    this.peek.onpointerleave = () => this.delayClose();
    this.peek.onpointerdown = () => { this.held = true; };
    this.peek.addEventListener("focusin", () => { this.held = true; });
    this.root.append(this.peek);
    document.getElementById("app")!.append(this.root);
    this.root.onkeydown = e => {
      if (e.key === " " || e.key === "Enter") e.stopPropagation();
    };
    document.addEventListener("keydown",e=>{
      if (e.key !== "Escape" || !this.current || ui.dialog.open || ui.isEditingNote || ed.presenting || ed.inTransient) return;
      const tab = this.tabs.get(this.current);
      const focus = this.root.contains(document.activeElement);
      this.close();
      if (focus) tab?.focus({preventScroll:true});
      e.stopPropagation();
    });
    document.addEventListener("pointerdown",e=>{
      if (!this.pinned && this.current && !this.root.contains(e.target as Node) && !ui.dialog.open) this.close();
    },true);
    ed.onChange(kinds => {
      if (kinds.has("load")) {
        this.close();
        this.launch = undefined;
        this.tabs.clear();
        this.rails.left.replaceChildren();
        this.rails.right.replaceChildren();
      }
      if (kinds.has("items") && !ed.inTransient) this.sync();
    });
    assets.onLoaded(name => {
      if (!this.current) return;
      const it = ed.items.find(i=>i.id===this.current);
      if (it && isTucked(it) && (it.type==="image" ? it.src : it.photo) === name) this.show(it);
    });
  }

  private close() {
    clearTimeout(this.timer);
    if (this.current) this.tabs.get(this.current)?.setAttribute("aria-expanded","false");
    this.current = undefined;
    this.displayed = undefined;
    this.held = this.pinned = false;
    this.peek.hidden = true;
    this.peek.replaceChildren();
  }

  private delayClose() {
    if (!this.held && !this.pinned) this.timer = window.setTimeout(()=>this.close(),300);
  }

  private editable(c: Card) {
    return !this.ed.presenting && !this.ed.readOnly && !this.ed.inTransient && !c.locked && this.ed.items.includes(c);
  }

  tuck(c: Item, side: EdgeSide) {
    if (!canTuck(c) || !this.editable(c)) return;
    const v = this.ed.view;
    this.launch = {id:c.id, x:(c.x+c.w/2-v.x)*v.zoom, y:(c.y+c.h/2-v.y)*v.zoom};
    this.ed.commit(this.ed.items.map(i => i===c ? tucked(c,side) : i),"Tuck to edge",[]);
    this.ui.toast("Tucked away. Tap the sticker to peek.",2100);
  }

  hint(side?: EdgeSide) {
    if (side) this.root.dataset.drop = side;
    else delete this.root.dataset.drop;
  }

  private restore(c: Card, point?: Vec) {
    if (!isTucked(c) || !this.editable(c)) return;
    this.close();
    const it = returned(c, point);
    this.ed.commit(this.ed.items.map(i => i===c ? it : i),"Return to board",[]);
    if (!point) {
      const b = itemBBox(it);
      const w=this.ed.viewportW, h=this.ed.viewportH;
      const z=Math.max(.05,Math.min(this.ed.view.zoom, w*.78/Math.max(1,b.maxX-b.minX),h*.64/Math.max(1,b.maxY-b.minY)));
      this.ed.glideTo({x:it.x+it.w/2-w/(2*z), y:it.y+it.h/2-h/(2*z), zoom:z},260);
    }
  }

  private sync() {
    const cards = this.ed.items.filter(isTucked);
    const existing = new Set(cards.map(c=>c.id));
    for (const [id,b] of this.tabs) if (!existing.has(id)) {
      b.remove();
      this.tabs.delete(id);
    }
    if (this.current && !existing.has(this.current)) this.close();
    for (const c of cards) {
      let tab = this.tabs.get(c.id);
      if (!tab) {
        tab = action("",()=>{});
        tab.className = "edge-tab";
        tab.setAttribute("aria-expanded","false");
        this.bind(tab,c.id);
        this.tabs.set(c.id,tab);
      }
      const mark = sticker(c);
      if (tab.dataset.mark !== mark) {
        tab.dataset.mark = mark;
        tab.replaceChildren(icon(mark));
      }
      tab.style.setProperty("--paper-color", paper(c));
      tab.title = firstLine(c);
      tab.setAttribute("aria-label","Peek at " + tab.title + " · " + names[mark]);
      const rail = this.rails[c.edge];
      if (tab.parentElement !== rail) rail.append(tab);
      if (this.current === c.id && c !== this.displayed) this.show(c);
      if (this.launch?.id === c.id) {
        tab.scrollIntoView({block:"nearest"});
        const r = tab.getBoundingClientRect();
        if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
          const flying = icon(mark);
          flying.className = "edge-flight";
          this.root.append(flying);
          const from = this.launch;
          const anim = flying.animate([
            {left:from.x+"px",top:from.y+"px",transform:"translate(-50%,-50%) scale(1.9) rotate(-15deg)"},
            {left:(r.left+r.width/2)+"px",top:(r.top+r.height/2)+"px",transform:"translate(-50%,-50%) scale(.85) rotate(5deg)"}
          ],{duration:300,easing:"cubic-bezier(.2,.74,.28,1)"});
          anim.onfinish = anim.oncancel = () => flying.remove();
        }
      }
    }
    this.launch = undefined;
  }

  private bind(tab: HTMLButtonElement, id: string) {
    const find = () => this.ed.items.find(i=>i.id===id && isTucked(i));
    let drag: {x:number; y:number; pointer:number; ghost?:HTMLImageElement} | undefined;
    let suppress = false;
    tab.onpointerenter = e => {
      if (e.pointerType !== "mouse" || e.buttons || this.held || this.pinned) return;
      const c = find();
      if (c && isTucked(c)) this.show(c);
    };
    tab.onpointerleave = () => this.delayClose();
    tab.onclick = e => {
      if (suppress && e.detail) return;
      const c = find();
      if (!c || !isTucked(c)) return;
      if (this.current === id && this.held) return this.close();
      this.show(c);
      this.held=true;
      if (!e.detail) this.peek.querySelector("button")?.focus();
    };
    tab.onpointerdown = e => {
      if (e.button!==0 || !e.isPrimary) return;
      clearTimeout(this.timer);
      suppress=false;
      drag={x:e.clientX, y:e.clientY, pointer:e.pointerId};
      tab.setPointerCapture(e.pointerId);
    };
    tab.onpointermove = e => {
      if (!drag || e.pointerId!==drag.pointer || Math.abs(e.clientX-drag.x)<10 && !drag.ghost) return;
      if (!drag.ghost) {
        const c=find();
        if (!c || !isTucked(c) || !this.editable(c)) return;
        this.close();
        suppress=true;
        drag.ghost=icon(sticker(c));
        drag.ghost.className="edge-flight";
        this.root.append(drag.ghost);
      }
      drag.ghost.style.left=e.clientX+"px";
      drag.ghost.style.top=e.clientY+"px";
    };
    const end = () => { drag?.ghost?.remove(); drag=undefined; };
    tab.onlostpointercapture=tab.onpointercancel=end;
    tab.onpointerup = e => {
      if (!drag || e.pointerId!==drag.pointer) return;
      const moved=!!drag.ghost;
      end();
      if (!moved) return;
      const c=find();
      if (!c || !isTucked(c) || !this.editable(c)) return;
      const {clientX:x,clientY:y}=e;
      if (x<0 || x>innerWidth || y<0 || y>innerHeight) return;
      const leftEdge=sideTabsWidth()+42;
      if (x<leftEdge || x>innerWidth-42) {
        const side=x<leftEdge?"left":"right";
        if (side!==c.edge) this.ed.patchItem(id,()=>tucked(c,side),"Move edge sticker");
      } else this.restore(c,screenToWorld(this.ed.view,x,y));
    };
  }

  // Use the board renderer for images so rotation, mirrors, crop and opacity
  // match. A note attachment keeps its natural aspect ratio.
  private picture(container: HTMLElement, src: string, image?: ImageItem) {
    const bmp = this.assets.bitmap(src);
    if (!bmp) {
      container.textContent = this.assets.isMissing(src) ? "Picture not found" : "Loading picture…";
      return;
    }
    const box = image ? itemBBox(image) : {minX:0,minY:0,maxX:bmp.width,maxY:bmp.height};
    const w=box.maxX-box.minX, h=box.maxY-box.minY;
    const scale=640/Math.max(1,w,h);
    const canvas=document.createElement("canvas");
    canvas.setAttribute("aria-label","Reference picture");
    canvas.width=Math.max(1,Math.round(w*scale));
    canvas.height=Math.max(1,Math.round(h*scale));
    const ctx=canvas.getContext("2d")!;
    ctx.scale(scale,scale);
    ctx.translate(-box.minX,-box.minY);
    if (image) this.renderer.drawItem(ctx,image);
    else ctx.drawImage(bmp,0,0);
    container.replaceChildren(canvas);
  }

  private show(c: Card & {edge:EdgeSide}) {
    if (c.id!==this.current) this.close();
    clearTimeout(this.timer);
    this.current=c.id;
    this.displayed=c;
    this.tabs.get(c.id)?.setAttribute("aria-expanded","true");
    const p=this.peek;
    const locked=!this.editable(c);
    const scroll=p.querySelector(".edge-content")?.scrollTop ?? 0;
    p.dataset.side=c.edge;
    p.hidden=false;
    p.innerHTML='<header><strong></strong></header><div class="edge-content"></div><footer></footer>';
    const header=p.querySelector("header")!, footer=p.querySelector("footer")!;
    const content=p.querySelector<HTMLElement>(".edge-content")!;
    header.prepend(icon(sticker(c)));
    header.querySelector("strong")!.textContent=this.pinned?"Pinned here":"Edge note";
    if (!locked) {
      const edit=action("",()=>this.edit(c),ICONS.pen);
      edit.setAttribute("aria-label","Edit card");
      header.append(edit);
    }
    const close=action("",()=>this.close(),ICONS.close);
    close.setAttribute("aria-label","Close reference");
    header.append(close);
    content.style.background=paper(c);
    if (c.type==="image" || c.photo) {
      const frame=document.createElement("div");
      content.append(frame);
      this.picture(frame,c.type==="image" ? c.src : c.photo!,c.type==="image" ? c : undefined);
    }
    if (c.type==="note") {
      let done=0, total=0;
      for (const [line,str] of c.text.split("\n").entries()) {
        if (/^[☐☑] /.test(str)) {
          const label=document.createElement("label");
          const check=document.createElement("input");
          check.type="checkbox";
          check.disabled=locked;
          check.checked=str.startsWith("☑");
          total++;
          if (check.checked) done++;
          check.onchange=()=>{
            if (this.editable(c)) {
              this.ed.patchItem(c.id,()=>({...c,text:toggleCheck(c.text,line)}),"Check task");
              queueMicrotask(()=>p.querySelector<HTMLInputElement>('[data-line="'+line+'"]')?.focus({preventScroll:true}));
            }
          };
          check.dataset.line=String(line);
          label.append(check,str.slice(2));
          content.append(label);
        } else {
          const text=document.createElement("div");
          text.textContent=str || "\u00a0";
          content.append(text);
        }
      }
      if (total) {
        const count=document.createElement("small");
        count.textContent=done+" / "+total+" done";
        content.append(count);
      }
    }
    content.scrollTop=scroll;
    const back=action("Return",()=>this.restore(c),ICONS.left);
    back.disabled=locked;
    if (locked) back.title="Unlock the layer to return it to the board.";
    const pin=action(this.pinned?"Pinned":"Keep open",()=>{
      this.pinned=!this.pinned;
      this.held=true;
      this.show(c);
      this.peek.querySelector<HTMLButtonElement>("footer button:last-child")?.focus({preventScroll:true});
    },ICONS.pin);
    pin.setAttribute("aria-pressed",String(this.pinned));
    footer.append(back,pin);
  }

  edit(c: Card) {
    if (!this.editable(c)) return;
    const ed=this.ed;
    const pending={mark:sticker(c),color:paper(c),photo:c.type==="note"?c.photo:undefined};
    if (this.current) this.held=true;
    this.ui.openDialog((root, close) => {
      root.classList.add("edge-dialog");
      root.innerHTML=`<h2>${c.type==="note"?"Note & sticker":"Picture sticker"}</h2>
        <div class="edge-options"></div>
        <h3>Edge sticker</h3><div class="edge-marks"></div>
        <p class="edge-hint">Drag to either side of the board to tuck this card away. Tap the sticker to peek.</p>
        <div class="actions"><button class="secondary">Cancel</button><button class="primary">Save</button></div>`;
      const options=root.querySelector<HTMLElement>(".edge-options")!;
      const marks=root.querySelector<HTMLElement>(".edge-marks")!;
      const save=root.querySelector<HTMLButtonElement>(".primary")!;
      root.querySelector<HTMLButtonElement>(".secondary")!.onclick=close;
      const pick=(group:HTMLElement,value:string)=>{
        for(const b of group.querySelectorAll("button")) b.setAttribute("aria-pressed",String(b.value===value));
      };
      for (const key of stickers) {
        const b=action("",()=>{pending.mark=key;pick(marks,key)});
        b.value=key;
        b.title=names[key];
        b.setAttribute("aria-label",names[key]+" sticker");
        b.append(icon(key));
        marks.append(b);
      }
      pick(marks,pending.mark);
      if (c.type==="note") {
        const note=c;
        options.innerHTML=`<label>Note text<textarea rows="3"></textarea></label>
          <div class="edge-photo"></div>
          <div class="edge-pick"><input type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden>
            <button class="secondary attach">${ICONS.picture}Add picture</button><button class="secondary detach">Remove</button></div>
          <small role="status">Or paste or drop a picture here.</small>
          <h3>Paper</h3><div class="edge-colors"></div>`;
        const field=options.querySelector("textarea")!;
        field.value=note.text;
        const colors=options.querySelector<HTMLElement>(".edge-colors")!;
        const setColor=(value:string)=>{
          pending.color=value;
          field.style.background=value;
          pick(colors,value);
        };
        const papers=[...NOTE_PAPERS];
        if (!papers.some(p=>p.value===note.color)) papers.push({name:"Current",id:"original",value:note.color});
        for (const paper of papers) {
          const b=action("",()=>setColor(paper.value));
          b.value=paper.value;
          b.style.background=paper.value;
          b.setAttribute("aria-label",paper.name+" paper");
          colors.append(b);
        }
        setColor(pending.color);
        const input=options.querySelector("input")!;
        const attach=options.querySelector<HTMLButtonElement>(".attach")!;
        const detach=options.querySelector<HTMLButtonElement>(".detach")!;
        const status=options.querySelector("small")!;
        const preview=options.querySelector<HTMLElement>(".edge-photo")!;
        let serial=0;
        const previewPhoto=()=>{
          const name=pending.photo;
          attach.innerHTML=ICONS.picture+(name?"Change picture":"Add picture");
          detach.hidden=preview.hidden=!name;
          if (!name) return preview.replaceChildren();
          this.picture(preview,name);
          if (!this.assets.bitmap(name)) void this.assets.whenLoaded([name]).then(()=>{
            if (root.isConnected && pending.photo===name) this.picture(preview,name);
          });
        };
        const load=async(file: File)=>{
          const run=++serial;
          save.disabled=attach.disabled=detach.disabled=true;
          status.textContent="Adding picture…";
          try {
            const asset=await this.assets.add(file);
            if (run!==serial || !root.isConnected) return;
            pending.photo=asset.name;
            previewPhoto();
            status.textContent="Save to attach the picture to this note.";
          } catch (err) {
            if (run===serial) status.textContent=err instanceof Error ? err.message : "Could not add this picture.";
          } finally {
            if (run===serial) save.disabled=attach.disabled=detach.disabled=false;
          }
        };
        attach.onclick=()=>input.click();
        input.onchange=()=>{const file=input.files?.[0];input.value="";if(file)void load(file)};
        detach.onclick=()=>{pending.photo=undefined;previewPhoto();status.textContent="Picture removed. Save to apply."};
        root.onpaste=e=>{
          const file=e.clipboardData?.files[0];
          if (file) {e.preventDefault();void load(file)}
        };
        root.ondragover=e=>e.preventDefault();
        root.ondrop=e=>{e.preventDefault();const file=e.dataTransfer?.files[0];if(file)void load(file)};
        previewPhoto();
      }
      save.onclick=()=>{
        if (!this.editable(c)) {
          close();
          return this.ui.toast("The board changed. Open this card again.");
        }
        const next=c.type==="image" ? {...c,sticker:pending.mark} :
          this.renderer.fitList({...c, sticker:pending.mark, color:pending.color, photo:pending.photo,
            text:options.querySelector("textarea")!.value});
        ed.patchItem(c.id,()=>next,"Edit reference");
        close();
      };
    });
  }
}
