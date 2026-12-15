import { expect, test, type Page } from "@playwright/test";

async function open(page:Page,phone=false) {
  if(phone) await page.setViewportSize({width:320,height:620});
  await page.addInitScript(phone=>{
    if(localStorage.getItem("whitey.workspace"))return;
    if(phone)localStorage.setItem("whitey.e2e.mobile","1");
    localStorage.setItem("whitey.settings",JSON.stringify({tourDone:true}));
    localStorage.setItem("whitey.workspace",JSON.stringify({format:"whitey",version:15,view:{x:0,y:0,zoom:1},
      items:[{id:"s",type:"shape",kind:"rect",color:"#49358b",width:2,fill:false,x1:66,y1:205,x2:244,y2:311}]}));
  },phone);
  await page.goto("/");
  await page.waitForFunction(()=>(window as any).whitey?.editor.items.length);
  await page.evaluate(()=>(window as any).whitey.editor.setTool("lasso"));
}
const items=(page:Page)=>page.evaluate(()=>(window as any).whitey.editor.items);
test("double-click a hollow shape to edit a label, then undo, redo and reopen it",async({page})=>{
  await open(page);
  await page.mouse.dblclick(149,245);
  const input=page.getByRole("textbox",{name:"Shape label"});
  await input.fill("Review & revise");
  await page.getByRole("button",{name:"Save label"}).click();
  expect((await items(page))[0].label).toBe("Review & revise");
  await page.keyboard.press("Control+z");
  expect((await items(page))[0].label).toBeUndefined();
  await page.keyboard.press("Control+y");
  await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem("whitey.workspace")!).items[0].label)).toBe("Review & revise");
  await page.reload();
  await expect.poll(async()=>(await items(page))[0].label).toBe("Review & revise");
  await page.keyboard.press("Control+f");
  await page.keyboard.type("revise");
  await expect(page.getByText(/1 (of|\/) 1/).first()).toBeVisible({timeout:2500});
});
test("phone toolbar pages forward and label editing fits a keyboard-height window",async({page})=>{
  await open(page,true);
  await page.mouse.click(67,252);
  const dock=page.locator("#contextbar");
  await dock.getByRole("button",{name:"More selection tools"}).click();
  await expect.poll(()=>dock.locator(".dock-scroll").evaluate(el=>el.scrollLeft)).toBeGreaterThan(10);
  await dock.getByRole("button",{name:"Edit label"}).click();
  await page.setViewportSize({width:320,height:285});
  await page.getByRole("textbox",{name:"Shape label"}).fill("First step");
  await expect(page.getByRole("button",{name:"Save label"})).toBeInViewport();
  expect(await page.locator("#dialog").evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
  await page.getByRole("button",{name:"Save label"}).click();
  expect((await items(page))[0].label).toBe("First step");
});

test("preview and convert only the selected outline, retaining writing and pen pressure on Undo", async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const ed = (window as any).whitey.editor;
    const outline = { id:"rough", type:"stroke", pressure:true, width:3, color:"#49358b",
      points:[[470,180],[590,260],[470,340],[350,260],[470,180]].flatMap(([x,y],n,vs) => {
        const b=vs[n+1];
        return b ? Array.from({length:10},(_,i)=>[x+(b[0]-x)*i/10,y+(b[1]-y)*i/10,.4+i/25]).flat() : [x,y,.46];
      }) };
    ed.commit([...ed.items,outline,{...outline,id:"letter",points:[435,260,.6,449,277,.52,489,243,.66]}],
      "Ink",["rough","letter"]);
  });
  const before = await items(page);
  const convert = page.getByRole("button",{ name:"Turn into shape" });
  await convert.click();
  const dialog = page.locator("#dialog");
  await expect(dialog.getByRole("button",{name:"Diamond"})).toHaveAttribute("aria-pressed","true");
  await dialog.getByRole("button",{name:"Ellipse"}).click();
  await dialog.getByRole("button",{name:"Cancel"}).click();
  expect(await items(page)).toEqual(before);
  await convert.click();
  await dialog.getByRole("button",{name:"Apply"}).click();
  const after = await items(page);
  expect(after).toEqual([before[0],expect.objectContaining({id:"rough",type:"shape",kind:"diamond"}),before[2]]);
  await page.keyboard.press("Control+z");
  expect(await items(page)).toEqual(before);
  await page.keyboard.press("Control+y");
  expect(await items(page)).toEqual(after);
});
