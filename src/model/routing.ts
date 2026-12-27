import { bboxIntersects, inflate, itemBBox } from "./geometry";
import { routeHint, isHidden, type BBox, type Item, type ShapeItem, type Vec } from "./types";
import { connectorPath } from "./connector-path";

// A sparse index keeps short connections local while dragging on a large board.
// Long paths and oversized pictures use a bounded fallback, never a world-sized grid.
type Obstacle = { id: string; box: BBox };
export function obstacles(items: readonly Item[]) {
  const bins = new Map<string, Obstacle[]>(), large: Obstacle[] = [], all: Obstacle[] = [];
  function cells(b: BBox, visit: (key: string) => void) {
    const x = Math.floor(b.minX/384), y = Math.floor(b.minY/384);
    const w = Math.floor(b.maxX/384)-x, h = Math.floor(b.maxY/384)-y;
    if (!Number.isFinite(w+h) || (w+1)*(h+1)>80) return false;
    for (let i=0;i<=w;i++) for (let j=0;j<=h;j++) visit((x+i)+","+(y+j));
    return true;
  }
  for (const item of items) {
    if (item.type==="stroke" || isHidden(item) || (item.type==="shape" &&
      (item.frame || item.panel || item.kind==="arrow" || item.kind==="line"))) continue;
    const o = {id:item.id,box:inflate(itemBBox(item), 7)};
    all.push(o);
    if (!cells(o.box, key => {
      const list=bins.get(key);
      if (list) list.push(o); else bins.set(key,[o]);
    })) large.push(o);
  }
  return (area: BBox) => {
    const nearby = new Set(large);
    const small=cells(area,key=>{ for (const o of bins.get(key) ?? []) nearby.add(o); });
    return (small ? [...nearby] : all).filter(o=>bboxIntersects(area,o.box));
  };
}

function segment(p:Vec,q:Vec) {
  return {minX:Math.min(p.x,q.x),maxX:Math.max(p.x,q.x),minY:Math.min(p.y,q.y),maxY:Math.max(p.y,q.y)};
}

// Test two short rectangular detours. Preserve the requested straight/curved line,
// adjusting just its label. All derived geometry stays out of board files.
export function routeAround(s: ShapeItem, nearby: ReturnType<typeof obstacles>): ShapeItem {
  const c=s.connector!;
  const old=c[routeHint];
  const plain = old ? {...s,connector:{...c,[routeHint]:undefined}} : s;
  if (c.route!=="elbow" && !c.label) return plain;
  const a={x:s.x1,y:s.y1}, b={x:s.x2,y:s.y2};
  const path=connectorPath(plain);
  const area=inflate(segment(a,b),Math.max(180,(path.label?.maxX??0)-(path.label?.minX??0)));
  const candidates=nearby(area);
  const blocks=candidates.filter(o=>o.id!==c.from && o.id!==c.to);
  const collisions=(points:Vec[]) => blocks.filter(o=>points.some((p,i)=>i && bboxIntersects(segment(points[i-1],p),o.box)));
  let bends:Vec[] | undefined;
  let center:Vec | undefined;
  const label=path.label;
  if (c.route==="elbow") {
    const hit=collisions(path.points);
    if (hit.length) {
      const vertical=c.elbowAxis==="y" || (!c.elbowAxis && Math.abs(b.y-a.y)>Math.abs(b.x-a.x));
      const turn=(p:Vec)=>vertical?{x:p.y,y:p.x}:p;
      const start=turn(a), end=turn(b), span=end.x-start.x;
      const lead=Math.sign(span)*Math.min(22,Math.abs(span)/5);
      const room=label ? (vertical ? label.maxX-label.minX : label.maxY-label.minY)/2+6 : 10;
      const low=hit.reduce((v,o)=>Math.min(v,vertical?o.box.minX:o.box.minY),Infinity)-room;
      const high=hit.reduce((v,o)=>Math.max(v,vertical?o.box.maxX:o.box.maxY),-Infinity)+room;
      // Adjacent objects can obstruct both nearest lanes. Try their outer
      // edges too, keeping the number of route candidates bounded.
      const lanes = new Set([low,high]);
      if (Math.abs(span)>32) for (const y of [low,high]) {
        const across = segment(turn({x:start.x+lead,y}),turn({x:end.x-lead,y}));
        for (const block of blocks) if (bboxIntersects(across,block.box)) {
          const edge = y===low ? (vertical ? block.box.minX : block.box.minY)-room :
            (vertical ? block.box.maxX : block.box.maxY)+room;
          if (Math.abs(edge-y) < 240 && lanes.size < 8) lanes.add(edge);
        }
      }
      let best=Infinity;
      if (Math.abs(span)>32) for (const y of lanes) {
        const x1=start.x+lead, x2=end.x-lead;
        const trial=[{x:x1,y:start.y},{x:x1,y},{x:x2,y},{x:x2,y:end.y}].map(turn);
        const count=collisions([a,...trial,b]).length;
        const cost=count*10000+Math.abs(y-start.y)+Math.abs(y-end.y);
        if (count<hit.length && cost<best) {
          best=cost; bends=trial;
          if (label) center=turn({x:(x1+x2)/2,y});
        }
      }
    }
  }
  // A label she has placed stays there.
  if (label && c.at===undefined) {
    const x=(label.minX+label.maxX)/2, y=(label.minY+label.maxY)/2;
    const w=(label.maxX-label.minX)/2, h=(label.maxY-label.minY)/2;
    const base=center??{x,y};
    const clear=(p:Vec)=>!candidates.some(o=>bboxIntersects(o.box,{minX:p.x-w,maxX:p.x+w,minY:p.y-h,maxY:p.y+h}));
    if (!clear(base)) {
      // Keep the label close to its line, even when both vertical offsets
      // land inside the same tall note. Test nearest free edges on both axes.
      const options: Vec[] = [];
      const labelBox={minX:base.x-w,maxX:base.x+w,minY:base.y-h,maxY:base.y+h};
      for (const {box} of candidates) {
        if (!bboxIntersects(box,labelBox)) continue;
        options.push({x:base.x,y:box.minY-h-2},{x:base.x,y:box.maxY+h+2},
          {x:box.minX-w-2,y:base.y},{x:box.maxX+w+2,y:base.y});
        if (options.length>=24) break;
      }
      const distance=(p:Vec)=>Math.abs(p.x-base.x)+Math.abs(p.y-base.y);
      const nearest = options.sort((a,b)=>distance(a)-distance(b))
        .find(p=>distance(p)<=Math.max(8*h, 128) && clear(p));
      if (nearest) center=nearest;
      else for(const offset of [2,4,6,8]) {
        const option=[-1,1].map(dir=>({x:base.x,y:base.y+dir*offset*h})).find(clear);
        if(option){center=option;break;}
      }
    }
  }
  if (!bends && !center) return plain;
  if (old && old.center?.x===center?.x && old.center?.y===center?.y && old.bends?.length===bends?.length &&
    (!bends || bends.every((p,i)=>p.x===old.bends![i].x && p.y===old.bends![i].y))) return s;
  return {...s,connector:{...c,[routeHint]:{bends,center}}};
}
