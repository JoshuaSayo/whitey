import { isWriting } from "./brushes";
import { isHidden, type Item, type ShapeItem, type StrokeItem } from "./types";
import { itemBBox } from "./geometry";
import { straighten } from "./straighten";

export type OutlineKind = "rect" | "ellipse" | "triangle" | "diamond";

function bounds(s:StrokeItem) {
  let x1=Infinity, y1=Infinity, x2=-Infinity, y2=-Infinity;
  for (let i=0; i<s.points.length; i+=3) {
    const x=s.points[i], y=s.points[i+1];
    x1=Math.min(x1,x); x2=Math.max(x2,x);
    y1=Math.min(y1,y); y2=Math.max(y2,y);
  }
  return { x1,y1,x2,y2 };
}

function guessKind(s:StrokeItem): OutlineKind | undefined {
  const result=straighten(s.points, 0.1);
  if (result?.kind==="polygon") return "triangle";
  if (result?.kind!=="rect" && result?.kind!=="ellipse") return;
  // A wide decision diamond is not a rotated square. Compare the outline to
  // the four sloping sides in normalized coordinates.
  const {x1,y1,x2,y2}=bounds(s);
  let err=0;
  for (let i=0; i<s.points.length; i+=3) {
    const u=Math.abs(2*(s.points[i]-x1)/(x2-x1)-1);
    const v=Math.abs(2*(s.points[i+1]-y1)/(y2-y1)-1);
    err+=Math.abs(u+v-1);
  }
  return err/(s.points.length/3)<.13 ? "diamond" : result.kind;
}

/** Only one enclosing pen stroke may change. Never consume a word or a second diagram. */
export function inkOutline(items:readonly Item[]) {
  const strokes = items.filter((it):it is StrokeItem =>
    it.type==="stroke" && isWriting(it) && !it.locked && !isHidden(it) && !it.groupId);
  if (!strokes.length) return;
  const stroke=strokes.reduce((a,b)=>{
    const area=(it:StrokeItem)=>{ const r=itemBBox(it); return (r.maxX-r.minX)*(r.maxY-r.minY); };
    return area(a)>=area(b) ? a : b;
  });
  const {x1,y1,x2,y2}=bounds(stroke);
  if (x2-x1<.1 || y2-y1<.1) return;
  for (const other of items) {
    if (other===stroke) continue;
    const b=itemBBox(other);
    if (b.minX<=x1 || b.maxX>=x2 || b.minY<=y1 || b.maxY>=y2) return;
  }
  const guess=guessKind(stroke);
  if (!guess && items.length>1) return;
  return {stroke,guess};
}

export function asShape(stroke:StrokeItem,kind:OutlineKind):ShapeItem {
  const {points:_points,pressure,highlight:_highlight,brush:_brush,...common}=stroke;
  const next:ShapeItem={...common,...bounds(stroke),type:"shape",kind,fill:false,width:stroke.width*(pressure ? .7 : 1)};
  if (kind==="rect") {
    const fit=straighten(stroke.points,.1);
    if (fit?.kind==="rect" && Math.abs(fit.rot)>.01 && Math.abs(fit.rot)<.57)
      return {...next,x1:fit.cx-fit.w/2,x2:fit.cx+fit.w/2,y1:fit.cy-fit.h/2,y2:fit.cy+fit.h/2,rot:fit.rot};
  }
  return next;
}
