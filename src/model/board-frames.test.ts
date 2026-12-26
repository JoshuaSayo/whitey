import { describe, expect, it } from "vitest";
import { Editor } from "../editor/editor";
import { createDocument, parseDocument, serializeDocument } from "./document";
import { withNewIds } from "./paste";
import { exportRegion } from "./export";
import { hitTest, itemsBBox } from "./geometry";
import { frameItems, makeFrame, isBoardFrame, frameSlides, navigationTarget } from "./board-frames";
import { connectShape, followTargets } from "./connectors";
import { connectorPath } from "./connector-path";
import type { NoteItem, ShapeItem } from "./types";

const note = (id: string, x: number): NoteItem =>
  ({ id, type:"note", x, y:0, w:100, h:80, text:id, fontSize:16, color:"#ffffaa" });
const a = note("a",0), b = note("b",400);
const f = makeFrame(itemsBBox([a,b]),"Ideas");
const items = frameItems([a,b], f, new Set(["a","b"]));
const doc = createDocument();

describe("board frames and board links", () => {
  it("migrates v13 without turning shapes into frames", () => {
    const {doc: next} = parseDocument(JSON.stringify({...doc,version:13,items:[a,b]}));
    expect(next.version).toBe(27);
    expect(next.items).toEqual([a,b]);
  });
  it("round trips membership and jumps by stable ID and ignores malformed targets", () => {
    const link = {...a,id:"jump",jump:{kind:"frame" as const,id:f.id}};
    const parsed = parseDocument(serializeDocument({...doc,items:[...items,link]})).doc;
    expect(parsed.items.find(isBoardFrame)?.frame).toBe("Ideas");
    expect(parsed.items.find(i=>i.id==="a")?.frameId).toBe(f.id);
    expect(parsed.items.at(-1)?.jump).toEqual(link.jump);
    const bad = parseDocument(JSON.stringify({...doc,items:[{...link,frameId:"gone",jump:{kind:"url",id:"no"}}]}));
    expect(bad.doc.items[0].jump).toBeUndefined();
    expect(bad.doc.items[0].frameId).toBeUndefined();
  });
  it("does not split groups or panels around locked work", () => {
    const pair=[{...a,groupId:"notes"},{...b,groupId:"notes",locked:true as const}];
    expect(frameItems(pair,f,new Set(["a"])).slice(1)).toEqual(pair);
    const panel={...f,id:"panel",frame:undefined,panel:{radius:6}};
    const art={...a,panelId:"panel",locked:true as const};
    expect(frameItems([panel,art],f,new Set(["panel"])).slice(1)).toEqual([panel,art]);
  });
  it("keeps frame fits and member lookup local across a large board", () => {
    const frames=Array.from({length:100},(_,i)=>({...f,id:"f"+i,x1:i*1000,x2:i*1000+600}));
    const notes=Array.from({length:10000},(_,i)=>({...note("n"+i,(i%100)*1000+10),frameId:"f"+(i%100)}));
    const slides=frameSlides([...frames,...notes],1200,768);
    expect(slides).toHaveLength(100);
    expect(slides.find(s=>s.id==="f70")!.x).toBeCloseTo(70300);
  });
  it("hits the caption and leaves the interior free", () => {
    expect(hitTest(f,{x:f.x1+35,y:f.y1+14},1)).toBe(true);
    expect(hitTest(f,{x:190,y:30},1)).toBe(false);
  });
  it("keeps members when removing only the border, including undo and redo", () => {
    const ed=new Editor();
    ed.load(items,doc.view);
    ed.select([f.id]);
    ed.deleteSelection();
    expect(ed.items).toEqual([a,b]);
    ed.undo();
    expect(ed.items.find(i=>i.id==="a")?.frameId).toBe(f.id);
    ed.redo();
    expect(ed.items).toEqual([a,b]);
  });
  it("copies the right members and remaps links to the new frame", () => {
    const copies=withNewIds([...items,{...a,id:"jump",jump:{kind:"frame",id:f.id}}]);
    const copy=copies.find(isBoardFrame)!;
    expect(copy.id).not.toBe(f.id);
    expect(copies.filter(i=>i.frameId===copy.id)).toHaveLength(2);
    expect(copies.at(-1)?.jump?.id).toBe(copy.id);
    expect(withNewIds([items.find(i=>i.id==="a")!])[0].frameId).toBeUndefined();
  });
  it("exports overflow and resolves renamed frame and Spot links", () => {
    const all=[...items,{...note("edge",800),frameId:f.id},note("loose",210)];
    const result=exportRegion(all,"selection",new Set([f.id]),itemsBBox(all))!;
    expect(result.items.map(i=>i.id).sort()).toEqual([f.id,"a","b","edge"].sort());
    expect(result.bbox.maxX).toBeGreaterThan(900);
    const slides=frameSlides([{...f,frame:"New title"}],800,600);
    expect(navigationTarget({kind:"frame",id:f.id},slides,[])?.name).toBe("New title");
    expect(navigationTarget({kind:"spot",id:f.id},slides,[])).toBeUndefined();
    expect(navigationTarget({kind:"spot",id:f.id},[],slides)?.name).toBe("New title");
  });
  it("detours an elbow and its label around an intervening note, updating without drift", () => {
    const line:ShapeItem={type:"shape",kind:"arrow",id:"s",x1:50,y1:40,x2:450,y2:40,width:3,color:"#123456",fill:false,
      connector:{heads:"end",route:"elbow",label:"Plan"}};
    const wire=connectShape(line,[a,b],8);
    const next=followTargets([a,b,note("block",200),wire]);
    const path=connectorPath(next[3] as ShapeItem);
    expect(path.points.some(p=>p.y<0||p.y>80)).toBe(true);
    expect(path.label!.maxY<0||path.label!.minY>80).toBe(true);
    expect(followTargets(next)).toBe(next);
    const cleared=followTargets([a,b,next[3]]);
    expect(connectorPath(cleared[2] as ShapeItem).points).toHaveLength(2);
  });
});
