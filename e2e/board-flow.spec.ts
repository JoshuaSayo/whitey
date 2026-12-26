import { expect, test, type Page } from "@playwright/test";
import type { Editor } from "../src/editor/editor";

async function open(page:Page, phone = false) {
  await page.addInitScript(mobile=>{
    if(localStorage.getItem("whitey.workspace")) return;
    if(mobile) localStorage.setItem("whitey.e2e.mobile","1");
    localStorage.setItem("whitey.settings",JSON.stringify({tourDone:true}));
    const frame=(id:string,frame:string,x:number)=>({
      id,frame,type:"shape",kind:"rect",color:"#6741d2",width:2,fill:false,x1:x,x2:x+260,y1:170,y2:440
    });
    localStorage.setItem("whitey.workspace",JSON.stringify({
      format:"whitey",version:14,view:{x:0,y:0,zoom:1},
      meta:{created:"2026-12-01T00:00:00.000Z",modified:"2026-12-01T00:00:00.000Z",app:"0.1.35"},
      items:[frame("f2","Kyoto",1000),frame("f1","Tokyo",20),
        {type:"note",color:"#ffeaa8",id:"a",frameId:"f1",x:60,y:250,w:120,h:80,fontSize:18,text:"Train"}],
    }));
  },phone);
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText("Saved");
}

const board = (p:Page)=>p.evaluate(()=>{
  const ed:Editor=(window as any).whitey.editor;
  return {items:ed.items, view:ed.view};
});

for (const kind of ["Sticky note","Text box"]) {
  test("connect and continue with " + kind + " in a single undo",async({page})=>{
    await open(page);
    const initial=await board(page);
    await page.keyboard.press("c");
    await page.mouse.move(121,300);
    await page.mouse.down();
    await page.mouse.move(620,300,{steps:10});
    await page.mouse.up();
    await page.locator(".continue-end").getByRole("button",{name:kind,exact:true}).click();
    await page.locator(kind === "Text box" ? "#text-editor" : "#note-editor").fill("Lanterns");
    await page.keyboard.press("Escape");
    const after=await board(page);
    expect(after.items.at(-1)).toMatchObject({type:kind==="Text box"?"text":"note",text:"Lanterns"});
    expect(after.items[3]).toMatchObject({connector:{from:"a",to:after.items[4].id}});
    await page.keyboard.press("Control+z");
    expect((await board(page)).items).toEqual(initial.items);
    await page.keyboard.press("Control+y");
    expect((await board(page)).items).toEqual(after.items);
  });
}

test("keep an ordinary free end, with no extra history",async({page})=>{
  await open(page);
  await page.keyboard.press("c");
  await page.mouse.move(118,280);
  await page.mouse.down();
  await page.mouse.move(730,410,{steps:6});
  await page.mouse.up();
  await page.getByRole("button",{name:"Keep arrow"}).click();
  expect((await board(page)).items).toHaveLength(4);
  await page.keyboard.press("Control+z");
  expect((await board(page)).items).toHaveLength(3);
});

async function showFrames(page:Page){
  await page.evaluate(()=> (window as any).whitey.toggleMiniMap());
  await page.locator("#mini-map").getByRole("button",{name:/Frame overview/}).click();
  return page.locator(".frame-overview");
}

for(const phone of [false,true]){
  test("find and reorder frames independently of layers at "+(phone?"320px":"desktop"),async({page})=>{
    if(phone) await page.setViewportSize({width:320,height:580});
    await open(page,phone);
    const initial=await board(page);
    const modal=await showFrames(page);
    await expect(modal.locator("canvas").first()).toHaveAttribute("data-ready","true");
    expect(await modal.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
    expect(await page.locator("#dialog").evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
    await page.evaluate(()=>{
      const ui=(window as any).whitey.ui;
      ui.dialog.close();
      ui.frameOverview();
    });
    await expect(modal.locator("canvas").first()).toHaveAttribute("data-ready","true");
    await modal.getByRole("button",{name:"Move Kyoto up"}).click();
    await expect(modal.locator(".frame-name").first()).toHaveText("Kyoto");
    await modal.getByRole("searchbox").fill("kyoT");
    await expect(modal.locator(".frame-name")).toHaveCount(1);
    await modal.getByText("Kyoto",{exact:true}).click();
    await expect.poll(async()=>(await board(page)).view.x).toBeGreaterThan(200);
    await page.locator(".board-back").click();
    await expect.poll(async()=>(await board(page)).view).toEqual(initial.view);
    expect((await board(page)).items.map(i=>i.id)).toEqual(["f2","f1","a"]);
    await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem("whitey.workspace")!).items[0].frameOrder)).toBe(1);
    await page.reload();
    await expect(page.locator(".save-state")).toHaveText("Saved");
    if (phone) await page.setViewportSize({width:580,height:320});
    const reopened=await showFrames(page);
    await expect(reopened.locator(".frame-name").first()).toHaveText("Kyoto");
    await reopened.getByRole("button",{name:"Close frame overview"}).click();
    await page.keyboard.press("F5");
    await expect(page.locator(".present-label")).toContainText("Kyoto");
  });
}
