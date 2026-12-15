import { it, expect } from "vitest";
import type { StrokeItem } from "./types";
import { inkOutline, asShape } from "./ink-shape";

function pen(id:string, vertices:number[][]):StrokeItem {
  return {id,type:"stroke",width:3,color:"#4634a7",pressure:true,frameId:"f",
    points:vertices.flatMap(([x,y],index,vs)=>{
      const b=vs[index+1];
      return b ? Array.from({length:8},(_,i)=>[x+(b[0]-x)*i/8,y+(b[1]-y)*i/8,.56]).flat() : [x,y,.61];
    })};
}
it("recognizes a diamond or triangle and leaves the inner writing alone",()=>{
  const d=pen("a",[[50,0],[100,50],[50,100],[0,50],[50,0]]);
  const wide=pen("w",[[125,0],[250,50],[125,100],[0,50],[125,0]]);
  expect(inkOutline([wide])?.guess).toBe("diamond");
  const letter=pen("b",[[30,50],[55,52],[44,55]]);
  const t=pen("c",[[50,0],[100,100],[0,100],[50,0]]);
  expect(inkOutline([letter,d])).toMatchObject({stroke:d,guess:"diamond"});
  expect(inkOutline([t])?.guess).toBe("triangle");
  expect(asShape(d,"diamond")).toMatchObject({id:"a",type:"shape",kind:"diamond",frameId:"f",x1:0,y1:0,x2:100,y2:100});
  expect(d.points[2]).toBe(.56);
  expect(inkOutline([{...d,locked:true}])).toBeUndefined();
  expect(inkOutline([{...t,highlight:true}])).toBeUndefined();
  expect(inkOutline([d,t])).toBeUndefined();
});
it("does not silently decide what an open doodle means",()=>{
  const doodle=pen("d",[[0,0],[40,40],[10,90],[88,40]]);
  expect(inkOutline([doodle])?.stroke).toBe(doodle);
  expect(inkOutline([doodle])?.guess).toBeUndefined();
});