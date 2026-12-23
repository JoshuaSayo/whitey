import { describe, expect, it } from "vitest";
import { Editor } from "../editor/editor";
import { aimEnd, connectShape, detachLine, dragEnd, followTargets, isConnector, type Connected } from "./connectors";
import { connectorPath } from "./connector-path";
import { createDocument, parseDocument, serializeDocument } from "./document";
import { eraseAt } from "./erase";
import { findMatches } from "./find";
import { hitTest, itemBBox, translateItem } from "./geometry";
import { itemLabel } from "./layers";
import { duplicateItems } from "./operations";
import { parseClip, serializeClip, withNewIds } from "./paste";
import type { Item, NoteItem, ShapeItem } from "./types";

const note = (id: string, x: number, y = 0): NoteItem =>
  ({ id, type: "note", x, y, w: 100, h: 80, text: id, fontSize: 16, color: "#ffffaa" });
const a = note("a", 0), b = note("b", 400);
const arrow: ShapeItem = { type: "shape", kind: "arrow", id: "s", x1: 50, y1: 40, x2: 450, y2: 40, width: 3, color: "#7855cc", fill: false };
const edge = connectShape(arrow, [a,b], 8) as Connected;
const init = (items: Item[]) => {
  const ed = new Editor();
  ed.load(items, { x: 0, y: 0, zoom: 1 });
  return ed;
};

describe("sticky connectors", () => {
  it("places either free end exactly and constrains relative to the fixed end with Shift", () => {
    const s = Object.freeze({ ...arrow, dash: true as const, opacity: 0.6, frameId: "page" });
    expect(aimEnd(s, "from", { x: 501, y: -17 })).toEqual({ ...s, x1: 501, y1: -17 });
    expect(aimEnd(s, "to", { x: 465, y: 35 })).toEqual({ ...s, x2: 465, y2: 35 });
    const level = aimEnd(s, "from", { x: 45, y: 44 }, true);
    expect(level.y1).toBeCloseTo(s.y2);
    expect(level.x1).toBeCloseTo(s.x2 - Math.hypot(405, 4));
    const diagonal = aimEnd(s, "to", { x: 121, y: 112 }, true);
    expect(diagonal.x2 - diagonal.x1).toBeCloseTo(diagonal.y2 - diagonal.y1);
    expect(aimEnd(s, "to", { x: 50, y: 40 }, true)).toMatchObject({ x2: 50, y2: 40 });
  });

  it("detaches an old automatically pinned line in place, retaining styles on richer connectors", () => {
    const detached = detachLine(edge);
    expect(detached).toMatchObject({ kind: "arrow", x1: 100, x2: 400, width: 3 });
    expect(detached.connector).toBeUndefined();
    expect(detachLine({ ...edge, kind: "line", connector: { ...edge.connector, heads: "none" } })).toEqual({ ...detached, kind: "line" });
    const styled = { ...edge, connector: { ...edge.connector, label: "Start", route: "curved" as const, heads: "both" as const } };
    const free = detachLine(styled);
    expect(free.connector).toEqual({ label: "Start", route: "curved", heads: "both" });
    expect(edge.connector).toMatchObject({ from: "a", to: "b" });
    expect(followTargets([a, b, free])[2]).toMatchObject({ x1: 100, x2: 400 });
  });

  it("fits two edges, follows transient moves and keeps undo atomic", () => {
    expect(edge).toMatchObject({ x1: 100, x2: 400, connector: { from: "a", to: "b" } });
    const ed = init([a,b,edge]);
    ed.beginTransient();
    ed.updateTransient([a,translateItem(b,90,0),edge]);
    expect(ed.items[2]).toMatchObject({ x2: 490 });
    ed.endTransient("Move");
    ed.undo();
    expect(ed.items[2]).toBe(edge);
    ed.redo();
    expect(ed.items[2]).toMatchObject({ x2: 490 });
    expect(followTargets(ed.items)).toBe(ed.items);
  });

  it("never turns an ordinary line across a single picture into a connector", () => {
    expect(connectShape(arrow, [{ ...a, w: 500 }], 8)).toBe(arrow);
    expect(connectShape(arrow, [a], 8)).toBe(arrow);
    expect(connectShape(arrow, [a,{ ...b, hidden: true }], 8)).toBe(arrow);
    expect(connectShape(arrow, [a], 8, true).connector?.from).toBe("a");
  });

  it("binds notes, images, text, link cards and unfilled shapes", () => {
    const targets: Item[] = [
      { ...b, type: "image", src: "ref" },
      { ...b, type: "text" },
      { ...b, type: "link", title: "story", url: "https://example.org" },
      { ...arrow, id: "b", kind: "ellipse", x1: 400, y1: 0, x2: 500, y2: 80 },
      { ...arrow, id: "b", kind: "rect", x1: 400, y1: 0, x2: 500, y2: 80 },
    ];
    for (const target of targets) {
      expect(connectShape(arrow,[a,target],8)).toMatchObject({ x2: 400, connector: { to: "b" } });
    }
    expect(followTargets([a,{ ...b, rot: Math.PI / 2 },edge])[2]).toMatchObject({ x2: 410 });
  });

  it("attaches to the outline of a group, then its original member when ungrouped", () => {
    const group = [{ ...a, groupId: "g" }, { ...note("c",125), groupId: "g" }];
    const line = connectShape(arrow,[...group,b],8);
    expect(line.x1).toBe(225);
    expect(followTargets([a,b,line])[2]).toMatchObject({ x1: 100 });
    const inside = followTargets([{...a,groupId:"g"},{...b,groupId:"g"},edge]);
    expect(inside[2]).toMatchObject({x1:100,x2:400});
  });

  it("keeps elbows perpendicular to the attachment edge on diagonal layouts", () => {
    const elbow: Connected = { ...edge, connector: { ...edge.connector, route: "elbow" } };
    const moved = followTargets([a, note("b", 200, 170), elbow])[2] as Connected;
    const path = connectorPath(moved);
    expect(path.points[1].y).toBe(moved.y1);
    expect(path.points[2].y).toBe(moved.y2);
    expect(path.points[1].x).toBeGreaterThan(moved.x1);
  });

  it("reconnects either end and preserves its last point on deletion", () => {
    const target = note("next", 640);
    const moved = dragEnd(edge, "to", {x:680,y:45}, [a,b,target,edge], 8);
    const ed = init([a,target,moved]);
    expect(ed.items[2]).toMatchObject({ connector:{to:"next"}, x2:640 });
    ed.commit([a,ed.items[2]], "Delete");
    expect(ed.items[1]).toMatchObject({ x2:640, connector: { from:"a",to:undefined } });
    ed.undo();
    expect(ed.items[2]).toMatchObject({ connector:{to:"next"} });
    const detached = dragEnd(edge, "from", {x:200,y:140}, [a,b], 6);
    expect(detached.connector.from).toBeUndefined();
    expect(detached).toMatchObject({ x1:200, y1:140 });
  });

  it("preserves connections only within the copied selection", () => {
    const items = [a,b,edge];
    const copy = withNewIds(parseClip(serializeClip(items))!);
    const dup = duplicateItems(items,new Set(["a","b","s"])).items.slice(3);
    for (const set of [copy,dup]) {
      expect(set[2]).toMatchObject({connector:{from:set[0].id,to:set[1].id}});
      expect(set[0].id).not.toBe(a.id);
    }
    const [alone] = withNewIds([edge]);
    expect(isConnector(alone) && alone.connector.from).toBeUndefined();
  });

  it.each(["straight","curved","elbow"] as const)("shares %s path geometry across hit tests, erasing, labels and layers", route => {
    const shape: Connected = {...edge, y2:190, connector:{route,heads:"both",label:"Hana’s café"}};
    const path = connectorPath(shape);
    expect(path.heads).toHaveLength(2);
    const p = path.points.length === 2 ? {x:175,y:77.5} : path.points[1];
    expect(hitTest(shape,p,1)).toBe(true);
    const box = path.label!;
    expect(itemBBox(shape).minY).toBeLessThanOrEqual(box.minY);
    const at = {x:(box.minX+box.maxX)/2,y:(box.minY+box.maxY)/2};
    expect(eraseAt([a,b,shape],at,3,"precise")).toEqual([a,b]);
    expect(findMatches([shape],"CAFE")[0].id).toBe("s");
    expect(itemLabel(shape)).toContain("Hana’s café");
  });

  it("loads format 7 unchanged and round-trips connectors in the current format", () => {
    const old = parseDocument(JSON.stringify({...createDocument(),version:7,items:[a,b,arrow]}));
    expect(old.migratedFrom).toBe(7);
    expect(old.doc.version).toBe(21);
    expect(old.doc.items).toEqual([a,b,arrow]);
    const saved = serializeDocument({...createDocument(),items:[a,b,edge]});
    expect(parseDocument(saved).doc.items[2]).toEqual(edge);
  });

  it("clears invalid references, cycles and invalid styles in imported files", () => {
    const bad = {...edge, connector:{from:"s",to:"gone",heads:"bad",route:"bad",label:"  hello\nthere  "}};
    const doc=parseDocument(JSON.stringify({...createDocument(),items:[bad]})).doc;
    expect(doc.items[0]).toMatchObject({connector:{route:"straight", heads:"end",label:"hello there",from:undefined,to:undefined}});
  });
});
