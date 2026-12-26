import { describe, expect, it } from "vitest";
import { Editor } from "../editor/editor";
import { referencedAssets } from "./assets";
import { checklistLineAt, layoutNote } from "./checklist";
import { parseDocument, sanitizeItem, serializeDocument } from "./document";
import { canTuck, dropSide, photoHeight, returned, tucked } from "./edge";
import { isHidden, type NoteItem, type ImageItem } from "./types";

const src = "abcd12345678abcd.png";
const note:NoteItem = {id:"note", type:"note", x:30,y:50,w:220,h:230,text:"☐ Plan\n☑ Travel",color:"#fff1a6",fontSize:18};
const image:ImageItem = {id:"im",type:"image",src,x:0,y:0,w:100,h:80,flipX:true,rot:.3};

describe("edge notes",()=>{
  it("upgrades format 16, preserves a hidden layer and round trips both kinds",()=>{
    const old=parseDocument(JSON.stringify({format:"whitey",version:16,items:[note,{...image,hidden:true}]}));
    expect(old.migratedFrom).toBe(16);
    expect(old.doc.version).toBe(28);
    expect(old.doc.items).toEqual([note,{...image,hidden:true}]);
    const items=[tucked({...note,photo:src,sticker:"flower"},"right"),tucked(image,"left")];
    const again=parseDocument(serializeDocument({...old.doc,items}));
    expect(again.doc.items).toEqual(items);
    expect(again.doc.items.every(isHidden)).toBe(true);
    expect(referencedAssets(items)).toEqual([src]);
    expect(referencedAssets([items[0]])).toEqual([src]);
  });
  it("rejects unrecognized edges, sticker keys, file paths and hidden flags on visible cards",()=>{
    expect(sanitizeItem({...note,edge:"right",sticker:"__proto__",photo:"../temp.jpg"})).toEqual(note);
    expect(sanitizeItem({...image,edge:"top",hidden:true})).toEqual({...image,hidden:true});
    for(const extra of [{locked:true},{groupId:"g"},{panelId:"p"},{hidden:true},{topic:{order:0}}])
      expect(canTuck({...note,...extra} as NoteItem)).toBe(false);
  });
  it("keeps a picture when an illustrated sticky grows into a mind map",()=>{
    const topic={...note,photo:src,topic:{order:0}};
    const saved=parseDocument(JSON.stringify({format:"whitey",version:17,items:[topic]}));
    expect(saved.doc.items[0]).toMatchObject({photo:src,topic:{order:0}});
    expect(referencedAssets(saved.doc.items)).toEqual([src]);
  });
  it("restores original or dropped coordinates without modifying the original",()=>{
    const card=tucked(Object.freeze(image),"left");
    expect(returned(card)).toEqual(image);
    expect(returned(card,{x:350,y:600})).toEqual({...image,x:300,y:560});
    expect(image).not.toHaveProperty("hidden");
  });
  it("supports layer reveal and undo without leaving an orphan sticker",()=>{
    const ed=new Editor();
    ed.load([note],{x:0,y:0,zoom:1});
    ed.select(["note"]);
    ed.commit([tucked(note,"left")],"Tuck to edge",[]);
    ed.selectAll();
    expect(ed.selection.size).toBe(0);
    ed.setHidden(["note"],false);
    expect(ed.items[0]).toEqual(note);
    ed.undo();
    expect(ed.items[0]).toMatchObject({edge:"left",hidden:true});
    ed.undo();
    expect(ed.items[0]).toEqual(note);
    expect(ed.selectedItems()).toEqual([note]);
  });
  it("ignores small gestures, ordinary moves and releases outside the viewport",()=>{
    expect(dropSide(75,6,320)).toBe("left");
    expect(dropSide(300,319,320)).toBeUndefined();
    expect(dropSide(200,290,320)).toBeUndefined();
    expect(dropSide(42,-1,320)).toBeUndefined();
    expect(dropSide(240,313,320)).toBe("right");
  });
  it("matches checkboxes to the text below a picture, including at small sizes",()=>{
    const n={...note,photo:src,h:390};
    const layout=layoutNote(n,10,t=>[t]);
    expect(layout.top).toBe(n.y+20+photoHeight(n,10));
    expect(checklistLineAt(n,layout,{x:layout.left+5,y:n.y+20})).toBeUndefined();
    expect(checklistLineAt(n,layout,{x:layout.left+5,y:layout.top+9})).toBe(0);
    expect(checklistLineAt(n,layout,{x:layout.left+5,y:layout.top+layout.step+9})).toBe(1);
  });
});
