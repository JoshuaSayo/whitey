import { describe, it, expect } from "vitest";
import { parseDocument, sanitizeItem, serializeDocument } from "./document";
import type { ShapeItem } from "./types";
import { hitTest } from "./geometry";
import { fitShapeLabel, labelLayout } from "./shape-label";
import { followTargets } from "./connectors";

const box: ShapeItem = { id:"s", type:"shape", kind:"rect", x1:0, y1:0, x2:120, y2:120, width:2, color:"#785adb", fill:false };

describe("board diagrams", () => {
  it("upgrades format 15 in place and round trips labels, frame order and rotated outlines", () => {
    const frame = {...box, id:"f", frame:"Draft", frameOrder:7 };
    const old = parseDocument(JSON.stringify({format:"whitey", version:15, items:[frame, {...box,frameId:"f"}]}));
    expect(old.migratedFrom).toBe(15);
    expect(old.doc.version).toBe(25);
    expect(old.doc.items[0]).toMatchObject(frame);
    const items = [...old.doc.items, {...box, id:"d", kind:"diamond" as const, label:"Yes & no?", rot:.3},
      {...box, id:"t", kind:"triangle" as const, label:"Next"}];
    const again = parseDocument(serializeDocument({...old.doc, items}));
    expect(again.droppedItems).toBe(0);
    expect(again.doc.items).toEqual(items);
    expect(sanitizeItem({...frame,label:"no"})).not.toHaveProperty("label");
    expect(sanitizeItem({...box,kind:"line",label:"no"})).not.toHaveProperty("label");
  });
  it("hits real polygon edges and ends an arrow on the sloping sides", () => {
    const d = {...box, kind:"diamond" as const, label:"Check"};
    expect(hitTest(d,{x:6,y:6},0)).toBe(false);
    expect(hitTest(d,{x:60,y:60},0)).toBe(true);
    const wire = {...box,id:"c",kind:"arrow" as const,x2:180,y2:180,connector:{from:"s",route:"straight" as const,heads:"end" as const}};
    expect(followTargets([d,wire])[1]).toMatchObject({x1:90,y1:90});
    const t = {...d,kind:"triangle" as const};
    expect(hitTest(t,{x:30,y:60},1)).toBe(true);
    expect(hitTest(t,{x:15,y:15},0)).toBe(false);
    expect(followTargets([t,{...wire,y2:60}])[1]).toMatchObject({x1:90,y1:60});
  });
});

it("wraps long words and explicit lines in a tiny shape without losing text or moving its center", () => {
  const label = "Step 1\n絵を描こう LongUnbrokenLabelHere";
  const t = fitShapeLabel({...box,kind:"triangle",x2:22,y2:22},label);
  const layout = labelLayout(t,(s,size)=>Array.from(s).length*size*0.9);
  expect((t.x2+t.x1)/2).toBeCloseTo(11);
  expect(layout.lines.length).toBeGreaterThan(1);
  expect(layout.lines.join("").replace(/\s/g,"")).toBe(label.replace(/\s/g,""));
  expect(layout.size).toBeGreaterThan(8);
  expect(fitShapeLabel(t,"  ").label).toBeUndefined();
});
