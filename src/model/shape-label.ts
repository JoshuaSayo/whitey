import type { Item, ShapeItem } from "./types";

export function canLabel(it?: Item): it is ShapeItem {
  return it?.type === "shape" && !it.frame && !it.panel && it.kind !== "line" && it.kind !== "arrow";
}

// An inscribed rectangle keeps lines away from the sloping sides and the border.
function inset(s: ShapeItem) {
  const w = Math.abs(s.x2-s.x1), h = Math.abs(s.y2-s.y1);
  // A box as round as it gets is an ellipse where its short sides are.
  const rounded = (s.round ?? 0) * Math.min(w,h);
  const [fx,fy] = s.kind === "diamond" ? [.56,.42] : s.kind === "triangle" ? [.5,.4] :
    s.kind === "ellipse" ? [.76,.62] : [.92-.16*rounded/(w||1),.88-.26*rounded/(h||1)];
  const pad = Math.min(10+s.width, Math.min(w,h)*.12);
  return { x:(s.x1+s.x2)/2, y:(s.y1+s.y2)/2+(s.kind === "triangle" ? h*.2 : 0),
    width: Math.max(.01,(w-pad)*fx), height: Math.max(.01,(h-pad)*fy), fx, fy };
}

type Measure = (line:string, size:number) => number;
function wrap(text:string, max:number, measure:Measure, size:number) {
  const out:string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.split(/\s+/)) {
      const next = line ? line+" "+word : word;
      if (measure(next,size) <= max) { line = next; continue; }
      if (line) out.push(line);
      line = "";
      for (const ch of word) {
        if (line && measure(line+ch,size) > max) { out.push(line); line = ""; }
        line += ch;
      }
    }
    out.push(line);
  }
  return out;
}

/** Grow about the same center once on edit. Later user resizes reflow at render time. */
export function fitShapeLabel(s: ShapeItem, text: string): ShapeItem {
  const label = Array.from(text.trim()).slice(0,240).join("");
  if (!label) {
    const {label: _label, ...unlabeled} = s;
    return unlabeled;
  }
  const {fx,fy} = inset(s);
  const pad = 10+s.width;
  const w = Math.max(Math.abs(s.x2-s.x1), Math.min(250, Math.max(52,Math.sqrt(label.length)*21))/fx+pad);
  const lines = wrap(label, (w-pad)*fx, (str,n)=>Array.from(str).reduce((v,c)=>v+n*(c.charCodeAt(0)>255 ? 1 : .62),0), 15);
  const h = Math.max(Math.abs(s.y2-s.y1), lines.length*19/fy+pad);
  const cx = (s.x1+s.x2)/2, cy = (s.y1+s.y2)/2;
  return {...s, x1:cx-w/2, x2:cx+w/2, y1:cy-h/2, y2:cy+h/2, label};
}

export function labelLayout(s:ShapeItem, measure:Measure) {
  const {x,y,width,height} = inset(s);
  const text = s.label ?? "";
  let size = Math.min(20,height/1.2);
  let lines = wrap(text,width,measure,size);
  // The first pass also gives a safe lower bound when the box is very small.
  if (lines.length*size*1.2 > height) {
    let low = height/(1.2*lines.length), high = size;
    for (let i=0;i<7;i++) {
      const mid = (low+high)/2;
      if (wrap(text,width,measure,mid).length*mid*1.2 <= height) low = mid;
      else high = mid;
    }
    size = low;
    lines = wrap(text,width,measure,size);
  }
  return {lines, size, x, top:y-(lines.length-1)*size*.6, step:size*1.2, width};
}
