import { describe, expect, it } from "vitest";
import { Editor } from "../editor/editor";
import { frameSlides, makeFrame, orderedFrames, reorderFrames } from "../model/board-frames";
import { connectorPath } from "../model/connector-path";
import { connectShape, isConnector, followTargets } from "../model/connectors";
import { parseDocument, serializeDocument, createDocument } from "../model/document";
import { continueConnector } from "../editor/continue-connector";
import { withNewIds } from "../model/paste";
import type { NoteItem, ShapeItem } from "../model/types";

const view = {x:0,y:0,zoom:1};
const f = (id:string) => ({...makeFrame({minX:0,minY:0,maxX:400,maxY:300}, "Page"),id});
const note:NoteItem={type:"note",color:"#ffceaa",text:"A",id:"a",x:0,y:20,w:100,h:80,fontSize:16};
const board = {...createDocument(),items:[f("two"),note,f("one")]};
const wire:ShapeItem=connectShape({id:"c",type:"shape",kind:"arrow",x1:50,y1:60,x2:360,y2:60,
  color:"#222222",width:3,fill:false},[note],8,true);
describe("frame overview",()=>{
  it("upgrades 14 in slide order without changing the paint order",()=>{
    const old=parseDocument(JSON.stringify({...board,version:14}));
    expect(old.migratedFrom).toBe(14);
    expect(old.doc.version).toBe(27);
    expect(old.doc.items.map(i=>i.id)).toEqual(["two","a","one"]);
    expect(orderedFrames([...old.doc.items].reverse()).map(i=>i.id)).toEqual(["one","two"]);
    expect(frameSlides(old.doc.items,800,600).map(s=>s.name)).toEqual(["Page · 1","Page · 2"]);
  });
  it("round-trips a reorder and leaves all artwork and layers in place",()=>{
    const ed=new Editor();
    ed.load(board.items,view);
    const next=reorderFrames(ed.items,"two","one");
    expect(next.map(i=>i.id)).toEqual(["two","a","one"]);
    expect(next[1]).toBe(note);
    ed.commit(next,"Reorder frames");
    const doc=parseDocument(serializeDocument({...board,items:[...ed.items]})).doc;
    expect(orderedFrames(doc.items).map(i=>i.id)).toEqual(["two","one"]);
    ed.undo();
    expect(orderedFrames(ed.items)[0].id).toBe("one");
    ed.redo();
    expect(orderedFrames(ed.items)[0].id).toBe("two");
    expect(reorderFrames(ed.items,"two","missing")).toBe(ed.items);
  });
  it("includes new copies last, skips hidden frames, sanitizes malformed order",()=>{
    const ed=new Editor();
    ed.load(reorderFrames(board.items,"two","one"),view);
    const copy=withNewIds([ed.items[0]])[0];
    ed.commit([...ed.items,copy],"Paste");
    expect(orderedFrames(ed.items).at(-1)?.id).toBe(copy.id);
    const restored=parseDocument(JSON.stringify({...board,items:[{...f("two"),frameOrder:-9},{...f("one"),hidden:true}]}));
    expect(orderedFrames(restored.doc.items).map(i=>i.id)).toEqual(["two"]);
    expect(orderedFrames(restored.doc.items)[0].frameOrder).not.toBe(-9);
  });
});
describe("continue a connector",()=>{
  it("keeps a vertical connector label beside a tall obstruction, with no drift",()=>{
    const line:ShapeItem = {...wire,x1:50,x2:50,y1:0,y2:480,connector:{route:"straight",heads:"end",label:"Read this"}};
    const result=followTargets([{...note,y:30,h:410},line]);
    const label=connectorPath(result[1] as ShapeItem).label!;
    expect(label.maxX < 0 || label.minX > 100).toBe(true);
    expect(followTargets(result)).toBe(result);
  });
  it("finds a clear elbow outside a pair of staggered blockers",()=>{
    const line:ShapeItem={...wire,x1:0,x2:480,y1:20,y2:20,connector:{route:"elbow",heads:"end",label:"Next"}};
    const result=followTargets([{...note,x:150,y:-20,h:80},{...note,id:"b",x:210,y:-115,h:80},
      {...note,id:"d",x:210,y:75,h:80},line]);
    const path=connectorPath(result[3] as ShapeItem);
    expect(path.points.some(p=>p.y < -115 || p.y > 155)).toBe(true);
  });
  it("places a note at the end, keeps both anchors and undoes both objects together",()=>{
    const ed=new Editor();
    ed.load([note],view);
    ed.commit([note,wire],"Connect",[wire.id]);
    const target=continueConnector(ed,wire.id,{...note,id:"b",text:"B"});
    expect(target?.x).toBeGreaterThan(350);
    expect(target?.y).toBe(20);
    expect(ed.items.find(isConnector)?.connector).toMatchObject({from:"a",to:"b"});
    ed.undo();
    expect(ed.items).toEqual([note]);
    ed.redo();
    expect(ed.items).toHaveLength(3);
  });
  it("never replaces an existing connection or attaches a loose start",()=>{
    const ed=new Editor();
    for(const c of [{from:"a",to:"b"},{}]){
      const line={...wire,connector:{...wire.connector!,...c,from:c.from}};
      ed.load([note,{...note,id:"b",x:400},line],view);
      const before=ed.items;
      expect(continueConnector(ed,line.id,{...note,id:"new"})).toBeUndefined();
      expect(ed.items).toBe(before);
    }
  });
});

describe("Restore from a backup", () => {
  const start = { pattern: "lines", paper: "sky" } as const;
  const place = { id: "now", name: "Now", x: 40, y: 60, zoom: 1.3 };
  const archive = {
    ...createDocument(), items: [note, { ...note, id: "b", x: 200 }],
    view: { x: -30, y: -40, zoom: 2 },
  };
  it("restores exactly the saved contents without attaching them to a replaced frame", () => {
    const ed = new Editor();
    const frame = f("previous");
    ed.load([frame], view, start, [place]);
    const before = ed.items;
    ed.select([frame.id]);
    ed.restoreBackup(archive);
    expect(ed.items).toEqual(archive.items);
    expect(ed.selection.size).toBe(0);
    expect(ed.look).toEqual({ pattern: "dots", paper: "cream" });
    expect(ed.spots).toEqual([]);
    // A tab switch reloads the board and retains this board's undo stack.
    ed.load(archive.items, archive.view, undefined, [], ed.history.save());
    ed.undo();
    expect(ed.items).toBe(before);
    expect(ed.selection.has(frame.id)).toBe(true);
    expect(ed.view).toEqual(view);
    expect(ed.look).toEqual(start);
    expect(ed.spots).toEqual([place]);
    ed.redo();
    expect(ed.view).toEqual(archive.view);
    expect(ed.items).toEqual(archive.items);
    expect(ed.spots).toEqual([]);
  });

  it("undoes later paper and saved-place edits one by one before the restore", () => {
    const ed = new Editor();
    ed.load([note], view, start, [place]);
    ed.restoreBackup(archive);
    ed.setLook({ paper: "mint" });
    const newer = { ...place, id: "new", name: "New" };
    ed.setSpots([newer]);
    ed.setView({ x: 5, y: 5, zoom: 1 });
    ed.undo();
    expect(ed.spots).toEqual([]);
    expect(ed.look.paper).toBe("mint");
    expect(ed.view).toEqual({ x: 5, y: 5, zoom: 1 });
    ed.undo();
    expect(ed.look.paper).toBe("cream");
    expect(ed.items).toEqual(archive.items);
    ed.undo();
    expect(ed.items).toEqual([note]);
    expect(ed.look).toEqual(start);
    expect(ed.spots).toEqual([place]);
    ed.redo(); ed.redo(); ed.redo();
    expect(ed.look.paper).toBe("mint");
    expect(ed.spots).toEqual([newer]);
  });
});
