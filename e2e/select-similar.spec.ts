import { expect, test, type Page } from "@playwright/test";
import type { Editor } from "../src/editor/editor";

async function fixture(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem("whitey.settings", JSON.stringify({tourDone:true}));
    const note = (id: string, x: number, frameId?: string, color = "#ffeaa8") => ({
      id, x, y: 245, frameId, color, type:"note", text:id, w:90, h:80, fontSize:18,
    });
    localStorage.setItem("whitey.workspace",JSON.stringify({
      format:"whitey",version:19,view:{x:0,y:0,zoom:1},
      meta:{created:"2026-12-01T00:00:00.000Z",modified:"2026-12-01T00:00:00.000Z",app:"0.2.2"},
      items:[{id:"desk",type:"shape",kind:"rect",frame:"Desk",x1:10,y1:150,x2:640,y2:455,color:"#7153be",width:2,fill:false},
        note("A",30,"desk"),note("B",160,"desk"),note("C",280,"desk","#ffdddd"),note("D",265),note("E",1600,"desk")],
    }));
  });
  await page.goto("/");
  await expect(page.locator(".save-state")).toHaveText("Saved");
  await page.evaluate(()=>(window as any).whitey.editor.setTool("lasso"));
}
async function open(page: Page) {
  await page.locator("#contextbar .board-actions").click();
  await page.getByRole("button",{name:"Select similar", exact:true}).click();
  return page.locator(".dlg.similar");
}
const selection = (page: Page) => page.evaluate(() => {
  const ed: Editor = (window as any).whitey.editor;
  return { ids: [...ed.selection], dirty: ed.history.canUndo };
});

test("preview matches, cancel without editing, then select by color or type only",async({page})=>{
  await fixture(page);
  await page.mouse.click(70,285);
  const dialog = await open(page);
  await expect(dialog.getByRole("button",{name:"Select 3"})).toBeEnabled();
  await dialog.getByRole("checkbox",{name:"Same color"}).uncheck();
  await expect(dialog.getByRole("button",{name:"Select 4"})).toBeEnabled();
  await dialog.getByText("Cancel").click();
  expect(await selection(page)).toEqual({ids:["A"],dirty:false});
  await open(page);
  await dialog.getByText("Select 3",{exact:true}).click();
  expect(await selection(page)).toEqual({ids:["A","B","D"],dirty:false});
});
test("320 px focused selection covers all matching members including offscreen ink or notes",async({page})=>{
  await page.setViewportSize({width:320,height:640});
  await fixture(page);
  await page.mouse.dblclick(115,165);
  await expect(page.locator(".frame-focus")).toBeVisible();
  await page.evaluate(()=>(window as any).whitey.editor.select(["A"]));
  const dialog=await open(page);
  await expect(dialog).toContainText("Desk");
  const choose=dialog.getByRole("button",{name:"Select 3"});
  await expect(choose).toBeInViewport({ratio:1});
  await choose.click();
  expect(await selection(page)).toEqual({ids:["A","B","E"],dirty:false});
  await page.keyboard.press("Delete");
  await page.keyboard.press("Control+z");
  expect(await selection(page)).toEqual({ids:["A","B","E"],dirty:false});
});
