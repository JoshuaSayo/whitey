import { expect, test, type Page } from "@playwright/test";

const asset = "a".repeat(64)+".png";
const note = { id:"visible", type:"note", x:150, y:180, w:190, h:140, fontSize:16, color:"#fff1a6", text:"Trip" };
const tucked = { ...note, id:"reference", text:"Private", hidden:true, edge:"left", photo:asset };
function board(items:object[]) {
  return JSON.stringify({format:"whitey",version: 24,items,view:{x:0,y:0,zoom:1}});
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
  await expect(page.locator(".boards-sheet .bp-board")).toHaveCount(2);
  await page.locator('.boards-sheet [data-board="main"] .bp-go').click();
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

test("an update waits for a failed background tab, then saves its changes before install", async ({ page }) => {
  await open(page);
  await page.evaluate(async () => {
    const app = (window as any).whitey;
    app.autosaver.setTiming(null);
    app.editor.commit([{ ...app.editor.items[0], text: "Unsent draft" }], "Edit");
    await app.createBoard("blank");
    if (app.tabs.active === "main") throw Error("Second tab did not open");
    const save = app.platform.saveWorkspace.bind(app.platform);
    app.platform.saveWorkspace = (json: string, id: string) => {
      if (id === "main" && !sessionStorage.allowSave) throw new Error("No space left on device");
      return save(json, id);
    };
    localStorage.setItem("whitey.e2e.update", JSON.stringify({ version: "9.9.9", notes: "QA" }));
    app.platform.relaunch = async () => {};
    await app.checkForUpdates(true);
  });
  await button(page, "Update now").click();
  const installed = () => page.evaluate(() => localStorage.getItem("whitey.e2e.update.installed"));
  await expect(page.locator(".update-dlg")).toContainText(/could not save|Restarting/);
  expect(await installed()).toBeNull();
  await expect(page.locator(".update-dlg")).toContainText("My board");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("whitey.workspace")!).items[0].text)).toBe("Trip");
  await page.evaluate(() => { sessionStorage.allowSave = "1"; });
  await button(page, "Update now").click();
  await expect.poll(installed).toBe("9.9.9");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("whitey.workspace")!).items[0].text)).toBe("Unsent draft");
});

test("a denied final write keeps the latest edit in memory, then retries cleanly", async ({ page }) => {
  await open(page);
  const blocked = await page.evaluate(async () => {
    const app = (window as any).whitey;
    const save = app.platform.saveWorkspace;
    app.platform.saveWorkspace = async () => { throw Error("Access denied"); };
    app.editor.commit([{ ...app.editor.items[0], text: "Train times" }], "Edit");
    const ok = await app.flushAll();
    app.platform.saveWorkspace = save;
    return { ok, original: JSON.parse(localStorage.getItem("whitey.workspace")!).items[0].text,
      latest: app.editor.items[0].text, dirty: app.autosaver.isDirty };
  });
  expect(blocked).toEqual({ ok: false, original: "Trip", latest: "Train times", dirty: true });
  await expect(page.locator(".save-state")).toContainText(/Not saved/);
  expect(await page.evaluate(() => (window as any).whitey.flushAll())).toBe(true);
  await expect(page.locator(".save-state")).toHaveText("Saved");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("whitey.workspace")!).items[0].text)).toBe("Train times");
});

test("when every primary item is unreadable, preserve the file and recover the intact backup", async ({ page }) => {
  const broken = board([{ type: "missing-kind" }]);
  await page.addInitScript(({ broken, copy }) => {
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
    localStorage.setItem("whitey.workspace", broken);
    localStorage.setItem("whitey.backups", JSON.stringify([copy]));
  }, { broken, copy: backup(board([note])) });
  await page.goto("/");
  await page.waitForFunction(() => (window as any).whitey?.visited?.has("main"));
  await expect(page.locator(".toast-msg").last()).toContainText(/damaged|restored/);
  expect(await page.evaluate(() => (window as any).whitey.editor.items.map((i: any) => i.text))).toEqual(["Trip"]);
  expect(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith("whitey.corrupt."))
    .map(k => localStorage.getItem(k)))).toContain(broken);
});

test("a partially damaged snapshot cannot replace the current board", async ({ page }) => {
  await open(page, board([note]), [backup(board([{ ...note, text: "Partial" }, { type: "broken" }]))]);
  await page.evaluate(() => (window as any).whitey.showBackups());
  await page.locator(".backup-list button").last().click();
  await expect(button(page, "Restore this backup")).toHaveCount(0);
  await expect(page.locator(".toast-msg").last()).toContainText(/damaged|incomplete/);
  expect(await page.evaluate(() => (window as any).whitey.editor.items[0].text)).toBe("Trip");
});

test("partial damage and a failed safety copy leave the original bytes read-only", async ({ page }) => {
  const broken = board([note, { type: "broken" }]);
  await page.addInitScript(json => {
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
    localStorage.setItem("whitey.workspace", json);
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, data: string) {
      if (key === "whitey.backups") throw new DOMException("Disk full", "QuotaExceededError");
      return write.call(this, key, data);
    };
  }, broken);
  await page.goto("/");
  await page.waitForFunction(() => (window as any).whitey?.editor.items.length);
  await expect(page.locator(".save-state")).toHaveText("Read-only");
  await page.keyboard.press("Control+s");
  expect(await page.evaluate(() => localStorage.getItem("whitey.workspace"))).toBe(broken);
});

test("the desktop close decision defaults to keeping unsaved work and allows an explicit discard", async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const app = (window as any).whitey;
    app.editor.commit([{ ...app.editor.items[0], text: "Keep me" }], "Edit");
    app.platform.saveWorkspace = async () => { throw Error("Full"); };
  });
  for (const discard of [false, true]) {
    const closing = page.evaluate(() => (window as any).whitey.prepareClose());
    await expect(page.locator("dialog[open]")).toContainText("My board");
    if (discard) await button(page, "Close without saving").click();
    else await page.keyboard.press("Escape");
    expect(await closing).toBe(discard);
    expect(await page.evaluate(() => (window as any).whitey.editor.items[0].text)).toBe("Keep me");
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem("whitey.workspace")!).items[0].text)).toBe("Trip");
  }
});

for (const action of ["switch", "close"] as const) {
  test(`manual tab ${action} waits for the last write and keeps a rejected edit on its own board`, async ({ page }) => {
    await open(page);
    await page.evaluate(async action => {
      const app = (window as any).whitey;
      await app.createBoard("blank");
      const other = app.tabs.active;
      await app.switchTab("main");
      app.autosaver.setTiming(null);
      app.editor.commit([{ ...app.editor.items[0], text: "Lost train" }], "Edit");
      let reject!: (err: Error) => void;
      const wait = new Promise<void>((_, fail) => { reject = fail; });
      const save = app.platform.saveWorkspace.bind(app.platform);
      app.platform.saveWorkspace = () => wait;
      const saving = app.saveNow();
      const changing = action === "switch" ? app.switchTab(other) : app.closeTab("main");
      // Allow the destination to open if it doesn't wait for the pending write.
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      app.platform.saveWorkspace = save;
      reject(Error("No space"));
      await saving;
      (window as any).changing = changing;
    }, action);
    if (action === "close") {
      await expect(page.locator("dialog[open]")).toContainText("Save “My board”");
      await button(page, "Cancel").click();
    }
    const result = await page.evaluate(async () => {
      const app = (window as any).whitey;
      await (window as any).changing;
      const dirtyOther = app.tabs.active !== "main" && app.autosaver.isDirty;
      await app.switchTab("main");
      const ok = await app.flushAll();
      return { dirtyOther, ok, current: app.editor.items[0]?.text,
        persisted: JSON.parse(localStorage.getItem("whitey.workspace")!).items[0].text };
    });
    expect(result).toEqual({ dirtyOther: false, ok: true, current: "Lost train", persisted: "Lost train" });
  });
}

test("dismissing restore while the safety copy is pending cannot replace a different tab", async ({ page }) => {
  await open(page, board([note]), [backup(board([{ ...note, text: "Archive" }]))]);
  await page.evaluate(async () => {
    const app = (window as any).whitey;
    await app.createBoard("blank");
    await app.switchTab("main");
    const save = app.platform.snapshotBackup.bind(app.platform);
    app.platform.snapshotBackup = (...args: string[]) => args[1] === "before-restore"
      ? new Promise<void>(resolve => { (window as any).releaseSnapshot = resolve; })
      : save(...args);
    await app.showBackups();
  });
  await page.locator(".backup-list button").last().click();
  await button(page, "Restore this backup").click();
  await page.waitForFunction(() => typeof (window as any).releaseSnapshot === "function");
  await page.keyboard.press("Escape");
  const other = await page.evaluate(async card => {
    const app = (window as any).whitey;
    await app.switchTab(app.tabs.tabs.find((t: any) => t.id !== "main").id);
    app.editor.commit([{ ...card, text: "Other tab" }], "Edit");
    (window as any).releaseSnapshot();
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    await app.flushAll();
    return JSON.parse((await app.platform.loadWorkspace(app.tabs.active)).main).items[0].text;
  }, note);
  expect(other).toBe("Other tab");
});

test("a blank board reveals Draw with Whitey only after its opening backup is safe", async ({ page }) => {
  await open(page);
  await page.evaluate(async () => {
    const app = (window as any).whitey;
    await app.createBoard("blank");
    await app.platform.saveWorkspace(JSON.stringify({
      format: "whitey", version: 12, items: [], view: { x: 0, y: 0, zoom: 1 },
    }), "main");
    const snapshot = app.platform.snapshotBackup.bind(app.platform);
    app.platform.snapshotBackup = (...args: unknown[]) => new Promise<void>((resolve, reject) => {
      (window as any).finishBackup = () => snapshot(...args).then(resolve, reject);
    });
    (window as any).changing = app.switchTab("main");
  });
  await page.waitForFunction(() => typeof (window as any).finishBackup === "function");
  const sketch = button(page, "Draw with Whitey");
  await expect(sketch).toBeHidden();
  await page.evaluate(async () => {
    (window as any).finishBackup();
    await (window as any).changing;
  });
  await expect(sketch).toBeVisible();
  await sketch.click();
  await expect(page.locator(".pose-stage")).toBeVisible();
});

test("a pending recovery copy blocks edits and background writes until it is safe", async ({ page }) => {
  await open(page);
  const broken = board([note, { type: "broken" }]);
  const result = await page.evaluate(async source => {
    const app = (window as any).whitey;
    await app.createBoard("blank");
    await app.platform.saveWorkspace(source, "main");
    let start!: () => void, fail!: (e: Error) => void;
    const started = new Promise<void>(resolve => { start = resolve; });
    app.platform.snapshotBackup = () => new Promise<void>((_, reject) => { fail = reject; start(); });
    const switching = app.switchTab("main");
    await started;
    const held = app.editor.readOnly && !app.autosaver.enabled;
    app.editor.commit([{ ...app.editor.items[0], text: "Too soon" }], "Early edit");
    await app.flushAll();
    fail(Error("No space"));
    await switching;
    return { held, readOnly: app.editor.readOnly, source: localStorage.getItem("whitey.workspace") };
  }, broken);
  expect(result).toEqual({ held: true, readOnly: true, source: broken });
});

test("Escape cannot leave the board editable while its installer is running", async ({ page }) => {
  await open(page);
  await page.evaluate(async () => {
    const app = (window as any).whitey;
    app.showUpdateDialog({
      version: "9.9.9", currentVersion: "1", notes: "QA",
      install: () => new Promise((_, reject) => {
        (window as any).finishUpdate = () => reject(Error("Download failed"));
      }),
    });
  });
  await button(page, "Update now").click();
  await page.waitForFunction(() => typeof (window as any).finishUpdate === "function");
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog[open] .update-dlg")).toBeVisible();
  expect(await page.evaluate(() => (window as any).whitey.prepareClose())).toBe(false);
  await page.evaluate(() => (window as any).finishUpdate());
  await expect(page.locator(".update-status")).toContainText("Download failed");
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog[open]")).toHaveCount(0);
});

test("a transient tab list read error cannot replace the saved list on close", async ({ page }) => {
  const tabs = JSON.stringify({ version: 1, active: "main", tabs: [
    { id: "main", name: "My novel" }, { id: "trip", name: "Research" },
  ], closed: [] });
  await page.addInitScript(tabs => {
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
    localStorage.setItem("whitey.tabs", tabs);
    const read = Storage.prototype.getItem;
    let fail = true;
    Storage.prototype.getItem = function (key: string) {
      if (key === "whitey.tabs" && fail) {
        fail = false;
        throw new Error("Storage busy");
      }
      return read.call(this, key);
    };
  }, tabs);
  await page.goto("/");
  await page.waitForFunction(() => (window as any).whitey?.tabs);
  const actual = await page.evaluate(async () => {
    const app = (window as any).whitey;
    await app.flushAll();
    return { readOnly: app.editor.readOnly, saved: localStorage.getItem("whitey.tabs") };
  });
  expect(actual).toEqual({ readOnly: true, saved: tabs });
});

test("an unavailable boards folder cannot turn a damaged tab list into a permanent empty list", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("whitey.settings", JSON.stringify({ tourDone: true }));
    localStorage.setItem("whitey.tabs", "interrupted");
    Storage.prototype.key = () => { throw Error("Folder offline"); };
  });
  await page.goto("/");
  await page.waitForFunction(() => (window as any).whitey?.visited.has("main"));
  const state = await page.evaluate(async () => {
    const app = (window as any).whitey;
    await app.flushAll();
    return [app.editor.readOnly, localStorage.getItem("whitey.tabs")];
  });
  expect(state).toEqual([true, "interrupted"]);
});

test("failed replay writes keep the window open even after a successful board save", async ({ page }) => {
  await open(page);
  await page.evaluate(async () => {
    const app = (window as any).whitey;
    await app.recording.open("main");
    app.recording.start();
    app.editor.commit([{ ...app.editor.items[0], text: "Second frame" }], "Edit");
    app.platform.saveReplay = async () => { throw Error("Full"); };
    (window as any).closing = app.prepareClose();
  });
  await expect(page.locator("dialog[open]")).toContainText(/time-lapse|recording/);
  await button(page, "Keep open").click();
  expect(await page.evaluate(() => (window as any).closing)).toBe(false);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("whitey.workspace")!).items[0].text)).toBe("Second frame");
});

for (const choice of ["Save and close", "Close without saving"]) {
  test(`manual tab never accepts an edit it cannot retain during ${choice}`, async ({ page }) => {
    await open(page);
    await page.evaluate(async choice => {
      const app = (window as any).whitey;
      await app.createBoard("blank");
      await app.switchTab("main");
      app.autosaver.setTiming(null);
      app.editor.commit([{ ...app.editor.items[0], text: "Keep the last edit" }], "Edit");
      const method = choice === "Save and close" ? "saveWorkspace" : "snapshotBackup";
      const write = app.platform[method].bind(app.platform);
      app.platform[method] = (...args: unknown[]) => new Promise<void>((resolve, reject) => {
        (window as any).finishWrite = () => {
          app.platform[method] = write;
          write(...args).then(resolve, reject);
        };
      });
      (window as any).closing = app.closeTab("main");
    }, choice);
    await button(page, choice).click();
    await page.waitForFunction(() => typeof (window as any).finishWrite === "function");
    const result = await page.evaluate(async () => {
      const app = (window as any).whitey;
      app.editor.commit([{ ...app.editor.items[0], text: "Too late" }], "Edit");
      const remaining = app.editor.items[0].text;
      (window as any).finishWrite();
      await (window as any).closing;
      return { remaining, editable: !app.editor.readOnly, closed: app.tabs.closed.some((t: any) => t.id === "main") };
    });
    expect(result).toEqual({ remaining: "Keep the last edit", editable: true, closed: true });
  });
}

test("after a rejected tab close the current board can still be edited and saved", async ({ page }) => {
  await open(page);
  await page.evaluate(async () => {
    const app = (window as any).whitey;
    await app.createBoard("blank");
    await app.switchTab("main");
    app.autosaver.setTiming(null);
    app.editor.commit([{ ...app.editor.items[0], text: "Still here" }], "Edit");
    const write = app.platform.saveWorkspace;
    app.platform.saveWorkspace = async () => {
      app.platform.saveWorkspace = write;
      throw Error("No space");
    };
    (window as any).closing = app.closeTab("main");
  });
  await button(page, "Save and close").click();
  expect(await page.evaluate(async () => {
    await (window as any).closing;
    const app = (window as any).whitey;
    app.editor.commit([{ ...app.editor.items[0], text: "Space freed" }], "Edit");
    await app.flushAll();
    return [app.tabs.active, JSON.parse(localStorage.getItem("whitey.workspace")!).items[0].text];
  })).toEqual(["main", "Space freed"]);
});

test("Undo after Restore brings back the current board, paper, saved places and view together", async ({ page }) => {
  const current = {
    ...JSON.parse(board([note])),
    look: { pattern: "lines", paper: "sky" },
    spots: [{ id: "finish", name: "Finish", x: 80, y: 90, zoom: 2 }],
    view: { x: 40, y: 60, zoom: 0.75 },
  };
  const older = {
    ...JSON.parse(board([{ ...note, text: "Earlier" }])),
    look: { pattern: "grid", paper: "mint" },
    spots: [{ id: "origin", name: "Start", x: 70, y: 35, zoom: 1 }],
    view: { x: -30, y: -60, zoom: 1.5 },
  };
  await open(page, JSON.stringify(current), [backup(JSON.stringify(older))]);
  const saved = () => page.evaluate(async () => {
    await (window as any).whitey.flushAll();
    return JSON.parse(localStorage.getItem("whitey.workspace")!);
  });
  await page.evaluate(() => (window as any).whitey.showBackups());
  await page.locator(".backup-list button").last().click();
  await button(page, "Restore this backup").click();
  await expect(page.locator(".backup-dlg")).not.toBeVisible();
  expect(await saved()).toMatchObject(older);
  await page.keyboard.press("Control+z");
  expect(await saved()).toMatchObject(current);
  await page.keyboard.press("Control+y");
  expect(await saved()).toMatchObject(older);
});

async function prepareTyping(page: Page, manual: boolean) {
  await open(page);
  await page.evaluate(async manual => {
    const app = (window as any).whitey;
    await app.createBoard("blank");
    await app.switchTab("main");
    if (manual) app.autosaver.setTiming(null);
    app.ui.editNote("visible");
  }, manual);
  await page.locator("#note-editor").fill("Before I go");
}

test("closing just after a pan saves the last view and closes on the first try", async ({ page }) => {
  await open(page);
  const result = await page.evaluate(async () => {
    const app = (window as any).whitey;
    await app.createBoard("blank");
    await app.switchTab("main");
    app.editor.setView({ x: 250, y: 100, zoom: 1 });
    await Promise.resolve();
    app.editor.setView({ x: 278, y: 104, zoom: 1 });
    await app.closeTab();
    return {
      closed: app.tabs.closed[0]?.id,
      view: JSON.parse((await app.platform.loadWorkspace("main")).main).view,
    };
  });
  expect(result).toEqual({ closed: "main", view: { x: 278, y: 104, zoom: 1 } });
});

test("closing while the camera moves finishes the save at the last visible position", async ({ page }) => {
  await open(page);
  const result = await page.evaluate(async () => {
    const app = (window as any).whitey;
    await app.createBoard("blank");
    await app.switchTab("main");
    const frame = () => new Promise<void>(done => requestAnimationFrame(() => done()));
    const write = app.platform.saveWorkspace.bind(app.platform);
    app.platform.saveWorkspace = async (...args: unknown[]) => {
      await frame();
      await frame();
      return write(...args);
    };
    app.editor.glideTo({ x: 300, y: 200, zoom: 2 }, 10000);
    await frame();
    await frame();
    const before = app.editor.view;
    await app.closeTab();
    const saved = JSON.parse((await app.platform.loadWorkspace("main")).main);
    return { closed: app.tabs.closed[0]?.id, before, after: saved.view };
  });
  expect(result.closed).toBe("main");
  expect(result.after.x).toBeCloseTo(result.before.x, 1);
  expect(result.after.y).toBeCloseTo(result.before.y, 1);
  expect(result.after.zoom).toBeCloseTo(result.before.zoom, 3);
});

test("manual close asks about the words still being typed before detaching the tab", async ({ page }) => {
  await prepareTyping(page, true);
  await page.evaluate(() => {
    const w = window as any;
    w.closing = w.whitey.closeTab();
  });
  await button(page, "Save and close").click({ timeout: 4000 });
  const result = await page.evaluate(async () => {
    const w = window as any;
    await w.closing;
    const app = w.whitey;
    const saved = JSON.parse((await app.platform.loadWorkspace("main")).main);
    await app.reopenTab("main");
    return [saved.items[0].text, app.editor.items[0].text];
  });
  expect(result).toEqual(["Before I go", "Before I go"]);
});

test("Save during typing finishes with the words on disk and no further edit pending", async ({ page }) => {
  await prepareTyping(page, true);
  const result = await page.evaluate(async () => {
    const app = (window as any).whitey;
    await app.saveNow();
    return [JSON.parse((await app.platform.loadWorkspace("main")).main).items[0].text, app.autosaver.pending];
  });
  expect(result).toEqual(["Before I go", false]);
});

test("switching while typing saves the words to the outgoing board before the switch completes", async ({ page }) => {
  await prepareTyping(page, false);
  const result = await page.evaluate(async () => {
    const app = (window as any).whitey;
    // The editor has been open long enough for the last autosave to finish.
    await app.autosaver.flush();
    await app.switchTab(app.tabs.tabs.find((tab: any) => tab.id !== "main").id);
    return [JSON.parse((await app.platform.loadWorkspace("main")).main).items[0].text, app.editor.items.length];
  });
  expect(result).toEqual(["Before I go", 0]);
});
