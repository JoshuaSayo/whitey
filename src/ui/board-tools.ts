import { isWriting } from "../model/brushes";
import type { Editor } from "../editor/editor";
import { frameItems, frameSlides, isBoardFrame, makeFrame, navigationTarget, selectionForFrame, type BoardFrame } from "../model/board-frames";
import { isEmptyBBox, itemsBBox, translateItem } from "../model/geometry";
import { viewForSpot } from "../model/spots";
import type { BoardJump, Item } from "../model/types";
import { canPracticeCopy } from "../model/practice-copy";
import type { Renderer } from "../render/renderer";
import type { AppActions, WhiteyUI } from "./ui";
import { ICONS } from "./icons";
import { canTuck, isCard } from "../model/edge";
import { openListStyle } from "./checklist";
import { similarKind } from "../model/similar";
import { selectSimilar } from "./select-similar";
import { openFrameContents } from "./frame-contents";
import { openTidy } from "./tidy";
import "./board-tools.css";

export class BoardTools {
  constructor(private ui: WhiteyUI, private ed: Editor, private renderer: Renderer, private actions: AppActions) {}

  menu(anchor: HTMLElement) {
    const ed = this.ed;
    const sel = ed.selectedItems();
    if (!sel.length || ed.readOnly) return;
    const options: Parameters<WhiteyUI["showMenu"]>[1] = [];
    const frame = sel.find(isBoardFrame);
    if (frame && sel.length === 1) {
      options.push(
        { icon: "boardFrame", label: "Focus frame", run: () => this.actions.focusFrame(frame.id) },
        { icon: "layers", label: "Check frame contents", run: () => openFrameContents(this.ui, ed, this.renderer, frame.id) },
        { icon: "boardFrame", label: "Rename frame", run: () => void this.rename(frame) },
        { icon: "spot", label: "Fit frame", run: () => this.go({kind:"frame",id:frame.id}) },
        { icon: "spot", label: "Peek & pin", run: () => this.actions.connected.peekFrame(frame.id) },
        { icon: "minimap", label: "Frame overview", run: () => this.ui.frameOverview() },
        { icon: "present", label: "Present frames", run: () => this.actions.presentFrames(frame.id) },
        { icon: "picture", label: "Export frame", run: () => this.actions.exportBoard() },
        { icon: "ungroup", label: "Remove frame only", run: () => ed.deleteSelection() },
      );
    } else if (!frame) {
      const note = sel[0];
      if (sel.length === 1 && similarKind(note)) {
        options.push({ icon: "lasso", label: "Select similar", run: () => selectSimilar(this.ui, ed, this.renderer, note) });
      }
      if (sel.length === 1 && note.type === "note" && !note.topic) {
        options.push({icon:"listMap",label:"List style",run:()=>openListStyle(this.ui,ed,this.renderer,note)});
      }
      if (sel.length===1 && isCard(note)) {
        if (canTuck(note)) options.push(
          {icon:"pin",label:"Tuck to edge",run:()=>this.ui.edges.tuck(note,"right")}
        );
        options.push({icon:"palette",label:note.type==="note" ? "Note & sticker…" : "Picture sticker…",
          run:()=>this.ui.edges.edit(note)});
      }
      if (!ed.focusFrameId) options.push({ icon: "boardFrame", label: "Frame selection", run: () => void this.wrap() });
      if (sel.length > 1) options.push({icon:"tidy", label:"Tidy Up", run:()=>openTidy(this.ui,ed,this.renderer)});
      if (sel.some(i=>i.type==="stroke" && isWriting(i))) {
        options.push({ icon: "inkText", label: "Ideas to sticky notes", run: () => this.actions.ideas() });
        options.push({ icon: "brainDump", label: "Brain dump", run: () => this.actions.brainDump() });
      }
      if (canPracticeCopy(sel)) options.push({icon:"pose",label:"Practice from this",run:()=>this.actions.practiceCopy()});
      if (!ed.focusFrameId && ed.items.some(isBoardFrame)) options.push({icon:"layers",label:"Move to frame",run:()=>this.chooseFrame()});
      if (!ed.focusFrameId && sel.some(it=>it.frameId)) options.push({icon:"ungroup",label:"Leave frame",run:()=>this.assign()});
    } else {
      options.push({icon:"boardFrame",label:"Select frame only",run:()=>ed.selectExact([frame.id])});
    }
    options.push({ icon:"duplicate", label:"Copy section", run:()=>this.actions.copySection() });
    if (!ed.focusFrameId) options.push({ icon:"tidy", label:"Make Room", run:()=>this.ui.makeRoom() });
    options.push({ icon:"exportImage", label:this.actions.isMobile()?"Share as image":"Copy as image", run:()=>this.actions.exportBoard(true) });
    this.ui.showMenu(anchor, options);
  }

  private async wrap() {
    const ed = this.ed;
    const before = ed.items;
    const ids = selectionForFrame(before, ed.selection);
    const bounds = itemsBBox(before.filter(it=>ids.has(it.id)));
    if (isEmptyBBox(bounds)) return this.ui.toast("Unlock the group or panel before moving it into a frame.");
    const title = await this.ui.askText("Frame selection","Frame name","Frame " + (before.filter(isBoardFrame).length + 1),"Create frame");
    if (!title || ed.items !== before) return;
    const f = makeFrame(bounds,title);
    ed.commit(frameItems(before,f,ed.selection),"Frame selection",[f.id]);
    ed.revealItems([f.id]);
  }

  private async rename(frame: BoardFrame) {
    const title = await this.ui.askText("Rename frame","Frame name",frame.frame,"Rename");
    if (title && title !== frame.frame) {
      this.ed.patchItem(frame.id, it=>isBoardFrame(it)?{...it,frame:title}:it, "Rename frame");
    }
  }

  private assign(frame?: BoardFrame) {
    const ed=this.ed;
    const ids=selectionForFrame(ed.items,ed.selection);
    const box=itemsBBox(ed.items.filter(i=>ids.has(i.id)));
    if (isEmptyBBox(box)) return this.ui.toast("Unlock the group or panel before moving it into a frame.");
    const dx=frame ? (frame.x1+frame.x2-box.minX-box.maxX)/2 : 0;
    const dy=frame ? (frame.y1+frame.y2+32-box.minY-box.maxY)/2 : 0;
    ed.commit(ed.items.map(it=>ids.has(it.id)?{...translateItem(it,dx,dy),frameId:frame?.id}:it),
      frame?"Move to frame":"Leave frame");
    if (frame) this.go({kind:"frame",id:frame.id});
  }

  private slides() {
    return frameSlides(this.ed.items,this.ed.viewportW,this.ed.viewportH);
  }

  private chooseFrame() {
    const names = new Map(this.slides().map(s=>[s.id,s.name]));
    const frames=this.ed.items.filter(isBoardFrame).filter(f=>!f.locked && names.has(f.id));
    this.choices("Move to frame", frames.map(f=>({label:names.get(f.id)!,icon:"boardFrame",choose:()=>this.assign(f)})));
  }

  private choices(title:string, rows: {label:string;icon:"boardFrame"|"spot";choose:()=>void}[]) {
    this.ui.openDialog((root,close)=>{
      root.classList.add("board-choices");
      root.innerHTML="<h2></h2><div class='board-list'></div><div class='actions'><button class='secondary'>Cancel</button></div>";
      root.querySelector("h2")!.textContent=title;
      const list=root.querySelector(".board-list")!;
      root.querySelector("button")!.onclick=close;
      if (!rows.length) list.textContent="Create a frame or save a Spot first.";
      for (const row of rows) {
        const button=document.createElement("button");
        button.className="menu-item";
        button.innerHTML=ICONS[row.icon]+"<span></span>";
        button.querySelector("span")!.textContent=row.label;
        button.onclick=()=>{close();row.choose();};
        list.append(button);
      }
    });
  }

  link(item: Item) {
    const target=item.jump && navigationTarget(item.jump,this.slides(),this.ed.spots);
    const options = (kind:BoardJump["kind"], list:ReturnType<typeof frameSlides>) =>
      list.filter(p=>kind==="spot" || p.id!==item.id).map(p=>({
        icon:kind==="spot"?"spot" as const:"boardFrame" as const,
        label:(kind==="spot"?"Spot · ":"Frame · ")+p.name,
        choose:()=>this.ed.patchItem(item.id,it=>{
          if (it.type==="link" || it.type==="stroke" || it.type==="pose") return it;
          const {link:_url,...rest}=it;
          return {...rest,jump:{kind,id:p.id}};
        },"Link on board")
      }));
    this.choices(item.jump&&!target?"Destination missing · Choose another":"Link on this board",
      [...options("frame",this.slides()),...options("spot",[...this.ed.spots])]);
  }

  follow(id:string) {
    const item=this.ed.items.find(it=>it.id===id);
    if (!item?.jump) return;
    if (item.jump.board) { void this.actions.connected.follow(item); return; }
    if (!this.go(item.jump)) {
      if (this.ed.readOnly || this.ed.presenting || item.locked) this.ui.toast("This destination is unavailable.");
      else this.link(item);
    }
  }

  go(jump: BoardJump) {
    const ed=this.ed;
    const dest=navigationTarget(jump,this.slides(),ed.spots);
    if (!dest) return false;
    ed.leaveFrameFocus();
    if (!ed.presenting) this.actions.connected.remember();
    ed.clearSelection();
    ed.glideTo(viewForSpot(dest,ed.viewportW,ed.viewportH), 400);
    return true;
  }
}
