import { test, expect, type Page } from "@playwright/test";
import type { Editor } from "../src/editor/editor";
import type { NoteItem } from "../src/model/types";

const text = "Fuji trip\n☐ Camera\n☑ Tickets";
async function open(page:Page, mobile=false) {
  await page.addInitScript(({mobile,text})=>{
    if (localStorage.getItem("whitey.workspace")) return;
    if (mobile) localStorage.setItem("whitey.e2e.mobile","1");
    localStorage.setItem("whitey.settings",JSON.stringify({tourDone:true}));
    localStorage.setItem("whitey.workspace",JSON.stringify({
      format:"whitey",version:16,view:{x:0,y:0,zoom:1},
      meta:{created:"2026-12-01T00:00:00.000Z",modified:"2026-12-01T00:00:00.000Z",app:"0.1.37"},
      items:[{id:"trip",type:"note",x:60,y:185,w:200,h:145,fontSize:18,text,color:"#fff1a6"}],
    }));
  },{mobile,text});
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText("Saved");
  await page.evaluate(()=>((window as any).whitey.editor as Editor).setTool("lasso"));
}

const read = (p:Page) => p.evaluate(()=>((window as any).whitey.editor as Editor).items[0] as NoteItem);
const button = (page:Page,name:string) => page.getByRole("button",{name,exact:true});
const saved = (p:Page) => p.evaluate(()=>JSON.parse(localStorage.getItem("whitey.workspace")!));

async function tools(page:Page) {
  await page.evaluate(()=>((window as any).whitey.editor as Editor).select(["trip"]));
  await page.locator(".board-actions:visible").first().click();
}
async function drag(page:Page, x:number, y:number, tx:number, ty:number) {
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(tx,ty,{steps:9});
  await page.mouse.up();
}

test("drag to an edge, check a task while pinned, pan, return, undo and reopen",async({page})=>{
  await open(page);
  await drag(page,140,248,7,270);
  const tab=page.locator(".edge-tab");
  await expect(tab).toBeVisible();
  await expect.poll(()=>read(page)).toMatchObject({edge:"left",hidden:true,x:60,y:185});
  await tab.hover();
  const peek=page.locator(".edge-peek");
  await expect(peek).toBeVisible();
  await button(page,"Keep open").click();
  const rect=await peek.boundingBox();
  await page.mouse.move(850,460);
  await page.mouse.wheel(0,-200);
  await page.waitForTimeout(170);
  expect((await peek.boundingBox())?.x).toBe(rect?.x);
  await peek.getByRole("checkbox",{name:"Camera"}).check();
  await expect(peek).toContainText("2 / 2 done");
  await expect.poll(async()=>(await saved(page)).items[0].text).toContain("☑ Camera");
  expect((await saved(page)).version).toBe(24);
  await page.reload();
  await tab.click();
  await expect(peek).toContainText("2 / 2 done");
  await button(page,"Return").click();
  await expect(tab).toHaveCount(0);
  expect(await read(page)).toMatchObject({x:60,y:185});
  expect((await read(page)).hidden).toBeUndefined();
  await page.keyboard.press("Control+z");
  await expect(tab).toHaveCount(1);
  await page.keyboard.press("F5");
  await expect(tab).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(tab).toBeVisible();
  await page.evaluate(()=>((window as any).whitey.editor as Editor).setHidden(["trip"],false));
  await expect(tab).toHaveCount(0);
  expect((await read(page)).edge).toBeUndefined();
});

test("edge gestures respect Alt, cancellation, undo and a new drop location",async({page})=>{
  await open(page);
  await page.keyboard.down("Alt");
  await drag(page,140,248,12,218);
  await page.keyboard.up("Alt");
  expect((await read(page)).edge).toBeUndefined();
  await page.keyboard.press("Control+z");
  await page.mouse.move(140,248);
  await page.mouse.down();
  await page.mouse.move(1274,350,{steps:9});
  await expect(page.locator(".edge-notes")).toHaveAttribute("data-drop","right");
  await page.keyboard.press("Escape");
  await page.mouse.up();
  expect((await read(page))).toMatchObject({x:60,y:185});
  await expect(page.locator(".edge-notes")).not.toHaveAttribute("data-drop","right");
  await tools(page);
  await button(page,"Tuck to edge").click();
  const tab=page.locator(".edge-tab");
  await expect(tab).toBeVisible();
  const box=(await tab.boundingBox())!;
  await drag(page,box.x+20,box.y+20,530,390);
  await expect(tab).toHaveCount(0);
  expect(await read(page)).toMatchObject({x:430,y:317.5});
  await page.keyboard.press("Control+z");
  await expect(tab).toHaveCount(1);
});

for(const mobile of [false,true])test.describe(mobile?"phone edge notes":"desktop edge notes",()=>{
  test.use({viewport:mobile?{width:320,height:680}:{width:1200,height:800},hasTouch:true});
  test("attach, change paper and sticker, reopen, rotate, edit and remove the attachment",async({page})=>{
    await open(page,mobile);
    await tools(page);
    await button(page,"Note & sticker…").click();
    const dialog=page.locator(".edge-dialog");
    await dialog.locator('input[type="file"]').setInputFiles("website/media/plan-tasks.jpg");
    await expect(dialog.locator("canvas")).toBeVisible();
    await dialog.getByRole("button",{name:"Cherry blossom sticker"}).tap();
    await dialog.getByRole("button",{name:"Mint paper"}).tap();
    expect(await page.locator("#dialog").evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
    await dialog.locator(".primary").tap();
    const n=await read(page);
    expect(n).toMatchObject({color:"#cdeedb",sticker:"flower"});
    expect(n.photo).toMatch(/^[a-f0-9]+\.(jpg|png|webp)$/);
    expect(n.h).toBeGreaterThan(145);
    await tools(page);
    await button(page,"Tuck to edge").tap();
    const tab=page.locator(".edge-tab");
    await expect(tab).toHaveAttribute("data-mark","flower");
    await expect.poll(async()=>(await saved(page)).items[0].edge).toBe("right");
    await page.reload();
    await tab.tap();
    const peek=page.locator(".edge-peek");
    await expect(peek.locator("canvas")).toBeVisible();
    await expect(peek.locator("canvas")).toBeInViewport();
    if(mobile) await page.setViewportSize({width:640,height:320});
    await expect(peek.getByText("Keep open")).toBeInViewport();
    await peek.getByRole("button",{name:"Edit card"}).tap();
    await dialog.locator("textarea").fill("New draft");
    await dialog.locator(".detach").tap();
    await dialog.locator(".primary").tap();
    await expect(peek).toContainText("New draft");
    await expect(peek.locator("canvas")).toHaveCount(0);
    await peek.getByText("Return").tap();
    await expect(tab).toHaveCount(0);
    expect((await read(page)).photo).toBeUndefined();
  });
});

test("picture stickers report missing images, stay local to their board and respect locks",async({page})=>{
  await open(page);
  await page.evaluate(()=>{
    const ed:Editor=(window as any).whitey.editor;
    ed.commit([...ed.items,{id:"p",type:"image",x:400,y:190,w:200,h:120,src:"abcdef1234567890.png",
      flipX:true,rot:.15,sticker:"fuji"}],"Picture");
  });
  await drag(page,510,260,1270,360);
  const tab=page.locator(".edge-tab");
  await expect(tab).toHaveAttribute("data-mark","fuji");
  await tab.click();
  const peek=page.locator(".edge-peek");
  await expect(peek).toContainText("Picture not found");
  await page.evaluate(()=>((window as any).whitey.editor as Editor).setLocked(["p"],true));
  await expect(peek.getByRole("button",{name:"Return"})).toBeDisabled();
  await page.evaluate(()=>{
    const ed:Editor=(window as any).whitey.editor;
    ed.load([],{x:0,y:0,zoom:1});
  });
  await expect(tab).toHaveCount(0);
  await expect(peek).toBeHidden();
});

test("a touch drag tucks the note, but an interrupted drag restores it",async({page})=>{
  await page.setViewportSize({width:360,height:700});
  await open(page,true);
  const cdp=await page.context().newCDPSession(page);
  for(const cancel of [true,false]){
    await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:170,y:250}]});
    for (const x of [202,271,322,356])
      await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x,y:276}]});
    await cdp.send("Input.dispatchTouchEvent",{type:cancel?"touchCancel":"touchEnd",touchPoints:[]});
    await expect.poll(async()=>(await read(page)).edge).toBe(cancel?undefined:"right");
    expect((await read(page)).x).toBe(60);
  }
});
