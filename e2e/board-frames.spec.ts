import { expect, test, type Page } from "@playwright/test";
import type { Editor } from "../src/editor/editor";
import type { BoardFrame } from "../src/model/board-frames";

async function open(page: Page, mobile = false) {
  await page.addInitScript(phone => {
    if (localStorage.getItem("whitey.workspace")) return;
    const note = (id: string, x: number) => ({
      type: "note", id, text: id, x, y: 260, w: 100, h: 80, color: "#ffeaa8", fontSize: 18,
    });
    if (phone) localStorage.setItem("whitey.e2e.mobile", "1");
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
    localStorage.setItem("whitey.workspace", JSON.stringify({
      format: "whitey", version: 13, view: { x: 0, y: 0, zoom: 1 },
      meta: { created: "2026-12-01T00:00:00.000Z", modified: "2026-12-01T00:00:00.000Z", app: "0.1.34" },
      items: [note("A", 54), note("B", 182), note("C", 700)],
      spots: [{ id: "desk", name: "Desk", x: 950, y: 410, zoom: 0.6 }],
    }));
  }, mobile);
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText("Saved");
}

const select = (page:Page,...ids:string[]) => page.evaluate(ids=>{
  const ed: Editor = (window as any).whitey.editor;
  ed.setTool("lasso");
  ed.select(ids);
}, ids);

const snapshot = (page: Page) => page.evaluate(() => {
  const ed: Editor = (window as any).whitey.editor;
  const f = ed.items.find(i=>i.type==="shape" && i.frame) as BoardFrame;
  return { f, view: ed.view, items: ed.items };
});

async function action(page: Page, name:string) {
  await page.locator("#contextbar .board-actions").click();
  await page.getByRole("button", { name, exact: true }).click();
}

async function frame(page: Page) {
  await select(page,"A","B");
  await action(page,"Frame selection");
  await page.locator(".ask-input").fill("Chapter 1");
  await page.getByRole("button", { name:"Create frame", exact:true }).click();
  await expect.poll(async ()=>(await snapshot(page)).f?.frame).toBe("Chapter 1");
  return (await snapshot(page)).f;
}

test("frame header moves its notes, resize leaves them alone and removing the border is undoable",async({page})=>{
  await open(page);
  const f=await frame(page);
  const drag=async(x:number,y:number,dx:number,dy:number)=>{
    const v=(await snapshot(page)).view;
    await page.mouse.move((x-v.x)*v.zoom,(y-v.y)*v.zoom);
    await page.mouse.down();
    await page.mouse.move((x-v.x+dx)*v.zoom,(y-v.y+dy)*v.zoom,{steps:6});
    await page.mouse.up();
  };
  await drag(f.x1+55,f.y1+15,110,82);
  const moved=await snapshot(page);
  expect(moved.f.x1-f.x1).toBeCloseTo(110);
  expect(moved.items.find(i=>i.id==="A")).toMatchObject({x:164,y:342,frameId:f.id});
  expect(moved.items.find(i=>i.id==="C")).toMatchObject({x:700,y:260});
  await drag(moved.f.x2,moved.f.y2,70,50);
  const resized=await snapshot(page);
  expect(resized.f.x2).toBeGreaterThan(moved.f.x2+50);
  expect(resized.items.slice(1)).toEqual(moved.items.slice(1));
  await action(page,"Remove frame only");
  const free=await snapshot(page);
  expect(free.items).toHaveLength(3);
  expect(free.items.every(i=>!i.frameId)).toBe(true);
  await page.keyboard.press("Control+z");
  expect((await snapshot(page)).items).toEqual(resized.items);
});

test("board links survive renaming and reload, Back restores the view, missing targets can be replaced by Spots",async({page})=>{
  await open(page);
  const f=await frame(page);
  await select(page,"C");
  await page.locator("#contextbar .link-btn").click();
  await page.locator(".board-destination").click();
  await page.locator(".board-list").getByText("Frame · Chapter 1").click();
  await select(page,f.id);
  await action(page,"Rename frame");
  await page.locator(".ask-input").fill("Prologue");
  await page.keyboard.press("Enter");
  await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem("whitey.workspace")!).items[0].frame)).toBe("Prologue");
  await page.reload();
  await expect(page.locator(".save-state")).toHaveText("Saved");
  await page.context().setOffline(true);
  await select(page,"C");
  const before=await snapshot(page);
  expect(before.items.find(i=>i.id==="C")?.jump).toEqual({kind:"frame",id:f.id});
  await page.getByRole("button",{name:"Go to place"}).click();
  await expect.poll(async()=>(await snapshot(page)).view.zoom).toBe(2);
  expect(await page.locator(".board-back").evaluate(b=>b.scrollWidth<=b.clientWidth && b.scrollHeight<=b.clientHeight)).toBe(true);
  await page.locator(".board-back").click();
  await expect.poll(async()=>(await snapshot(page)).view).toEqual(before.view);
  await select(page,f.id);
  await action(page,"Remove frame only");
  await select(page,"C");
  await page.getByRole("button",{name:"Go to place"}).click();
  await expect(page.getByRole("heading",{name:/Destination missing/})).toBeVisible();
  await page.locator(".board-list").getByText("Spot · Desk").click();
  await page.getByRole("button",{name:"Go to place"}).click();
  await expect.poll(async()=>(await snapshot(page)).view.zoom).toBeCloseTo(0.6);
});

test("board tools stay usable at 320px and after rotation",async({page})=>{
  await page.setViewportSize({width:320,height:640});
  await open(page,true);
  await page.addStyleTag({content:"html{font-size:125%}"});
  await frame(page);
  await page.setViewportSize({width:640,height:320});
  await action(page,"Rename frame");
  await page.locator(".ask-input").fill("Summer");
  await page.getByRole("button",{name:"Rename",exact:true}).click();
  expect((await snapshot(page)).f.frame).toBe("Summer");
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(640);
});

test("export selects the named section, copied notes stay with their own frame, and frame slides override Spots",async({page})=>{
  await open(page);
  const original=await frame(page);
  await action(page,"Export frame");
  const dialog=page.getByRole("dialog");
  await expect(dialog.getByRole("radio",{name:"Selection (3)"})).toHaveAttribute("aria-checked","true");
  await dialog.getByRole("radio",{name:"SVG"}).click();
  const file=page.waitForEvent("download");
  await dialog.getByRole("button",{name:"Export SVG"}).click();
  const svg=(await import("node:fs")).readFileSync(await (await file).path(),"utf8");
  expect(svg).toContain(">Chapter 1</text>");
  expect(svg).toContain(">A</");
  expect(svg).toContain(">B</");
  expect(svg).not.toContain(">C</");
  await select(page,original.id);
  await page.keyboard.press("Control+c");
  await page.keyboard.press("Control+v");
  await expect.poll(async()=>(await snapshot(page)).items.length).toBe(7);
  const copies=(await snapshot(page)).items.slice(4);
  const copy=copies.find(it=>it.type==="shape" && it.frame)!;
  expect(copy.id).not.toBe(original.id);
  expect(copies.filter(it=>it.frameId===copy.id)).toHaveLength(2);
  await page.keyboard.press("Control+z");
  await select(page,original.id);
  await action(page,"Present frames");
  await expect(page.locator(".present-label")).toHaveText("1 / 1 · Chapter 1");
  await page.keyboard.press("Escape");
});

test("Shapes opens typed lists on a desktop and drawing a frame captures only the enclosed notes",async({page})=>{
  await open(page);
  const shapes=page.locator('[data-tour="shape"]');
  await shapes.click({button:"right"});
  await page.locator(".popover").getByText("Ideas to sticky notes",{exact:true}).click();
  await expect(page.locator(".ideas textarea").first()).toBeVisible();
  await page.keyboard.press("Escape");
  await shapes.click({button:"right"});
  await page.locator(".popover").getByText("Board frame",{exact:true}).click();
  await page.mouse.move(34,191);
  await page.mouse.down();
  await page.mouse.move(401,410,{steps:7});
  await page.mouse.up();
  const result=await snapshot(page);
  expect(result.f.frame).toBe("Frame 1");
  expect(result.items.filter(i=>i.frameId===result.f.id).map(i=>i.id)).toEqual(["A","B"]);
});
