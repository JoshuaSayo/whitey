import { expect, test, type Page } from "@playwright/test";

const asset = "a".repeat(64)+".png";
const note = { id:"visible", type:"note", x:150, y:180, w:190, h:140, fontSize:16, color:"#fff1a6", text:"Trip" };
const tucked = { ...note, id:"reference", text:"Private", hidden:true, edge:"left", photo:asset };
function board(items:object[]) {
  return JSON.stringify({format:"whitey",version:18,items,view:{x:0,y:0,zoom:1}});
}
function backup(json:string, n=1) {
  return {name:"20261214-000000-00"+n+"-periodic.whitey",modified:10000+n,size:json.length,json};
}
const button = (p:Page,name:string) => p.getByRole("button",{name,exact:true});
async function open(p:Page, main=board([note]), copies:object[]=[], phone=false) {
  await p.addInitScript(({main,copies,phone})=>{
    localStorage.setItem("whitey.settings",JSON.stringify({tourDone:true}));
    if (phone) localStorage.setItem("whitey.e2e.mobile","1");
    localStorage.setItem("whitey.workspace",main);
    localStorage.setItem("whitey.backups",JSON.stringify(copies));
  },{main,copies,phone});
  await p.goto("/");
  await p.waitForFunction(()=> (window as any).whitey?.editor.items.length>0);
}

test("a visible-only copy excludes tucked text and its picture, while the full copy keeps both",async({page})=>{
  await open(page,board([note,tucked]));
  await page.evaluate(async name=>{
    const app=(window as any).whitey;
    await app.platform.saveAsset(name,new Uint8Array([1,2,3]));
    void app.saveCopy();
  },asset);
  await expect(page.locator("dialog")).toContainText("1 hidden item");
  await button(page,"Cancel").click();
  expect(await page.evaluate(()=>localStorage.getItem("whitey.files"))).toBeNull();
  const copy=()=>page.evaluate(()=>JSON.parse(JSON.parse(localStorage.getItem("whitey.files")??"{}")["whiteboard.whitey"]??"null"));
  await page.evaluate(()=>{void (window as any).whitey.saveCopy()});
  await button(page,"Visible items only").click();
  await expect.poll(async()=> (await copy())?.items.length).toBe(1);
  const visible=await copy();
  expect(visible.items[0].id).toBe("visible");
  expect(JSON.stringify(visible)).not.toContain("Private");
  expect(visible.assets).toBeUndefined();
  await expect(page.locator(".edge-tab")).toHaveCount(1);
  await page.evaluate(()=>{void (window as any).whitey.saveCopy()});
  await button(page,"Include everything").click();
  await expect.poll(async()=> (await copy())?.items.length).toBe(2);
  expect((await copy()).assets[asset]).toBe("AQID");
});

test("recovery skips corrupt and partially damaged backups until an intact one is found",async({page})=>{
  await open(page,"{",[backup(board([note])),backup(board([tucked,{type:"invalid"}]),2),backup("{",3)]);
  await expect(page.locator(".toast-msg").last()).toContainText("restored a backup");
  expect(await page.evaluate(()=>(window as any).whitey.editor.items[0].id)).toBe("visible");
  expect(await page.evaluate(()=>Object.keys(localStorage).some(k=>k.startsWith("whitey.corrupt.")))).toBe(true);
});

test("a failed safety copy blocks restore and manual save reports the failure",async({page})=>{
  await open(page,board([note]),[backup(board([{...note,text:"Old"}]))]);
  await page.evaluate(async()=>{
    const a=(window as any).whitey;
    a.platform.snapshotBackup=async()=>{throw new Error("Full")};
    await a.saveNow();
  });
  await expect(page.locator(".toast-msg").last()).toContainText("backup failed");
  await page.evaluate(()=>(window as any).whitey.showBackups());
  await page.locator(".backup-list button").last().click();
  await button(page,"Restore this backup").click();
  await expect(page.locator(".toast-msg").last()).toContainText("Nothing was replaced");
  expect(await page.evaluate(()=>(window as any).whitey.editor.items[0].text)).toBe("Trip");
});

test("lost Android access can be reconnected without replacing the current board",async({page})=>{
  await page.setViewportSize({width:320,height:650});
  await open(page,board([note]),[],true);
  await page.evaluate(()=>{
    void (window as any).whitey.openRecent({name:"trip.whitey",path:"content://lost",action:"opened",at:Date.now()});
  });
  const picker=page.waitForEvent("filechooser");
  await button(page,"Choose file again").click();
  await (await picker).setFiles({name:"trip.whitey",mimeType:"application/json",buffer:Buffer.from(board([{...note,text:"Found"}]))});
  await expect.poll(()=>page.evaluate(()=>(window as any).whitey.editor.items[0]?.text)).toBe("Found");
  expect(await page.evaluate(()=>(window as any).whitey.recentFiles()[0].path)).toBe("trip.whitey");
  await page.locator(".boards-btn").click();
  await expect(page.locator(".board-card[data-tab]")).toHaveCount(2);
  await page.locator('.board-card[data-tab="main"]').click();
  await expect.poll(()=>page.evaluate(()=>(window as any).whitey.editor.items[0]?.text)).toBe("Trip");
});

test("phone storage review requires confirmation and respects saved files",async({page})=>{
  await page.setViewportSize({width:320,height:650});
  await open(page,board([note]),[backup(board([tucked]))],true);
  await page.evaluate(async protectedFile=>{
    const app=(window as any).whitey;
    const db=await new Promise<IDBDatabase>((resolve,reject)=>{
      const req=indexedDB.open("whitey-assets",1);
      req.onupgradeneeded=()=>req.result.createObjectStore("assets");
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
    });
    await new Promise<void>((resolve,reject)=>{
      const t=db.transaction("assets","readwrite");
      for (const key of [protectedFile,"b".repeat(64)+".woff"]) t.objectStore("assets").put(new Uint8Array([1]),key);
      t.oncomplete=()=>resolve();
      t.onerror=()=>reject(t.error);
    });
    db.close();
    app.openPreferences("saving");
  },asset);
  const review=button(page,"Review files");
  await expect(review).toBeVisible();
  await expect(button(page,"Remove permanently")).toBeHidden();
  await review.click();
  await expect(review).toBeHidden();
  const box=page.locator(".storage-review");
  await expect(box).toContainText("Pictures · 0");
  await expect(box).toContainText("Fonts · 1");
  expect(await box.evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
  await box.getByText("Cancel",{exact:true}).click();
  await expect(button(page,"Remove permanently")).toBeHidden();
  await review.click();
  await button(page,"Remove permanently").click();
  await expect(box).toContainText("Removed 1 unused file");
  await review.click();
  await expect(box).toContainText("No unused files found");
  expect(await page.evaluate(async name=>(await (window as any).whitey.platform.readAsset(name))[0],asset)).toBe(1);
});
