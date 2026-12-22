// Appended to trial.js in the WebDriver session only. Use the real Tauri
// dialogs. Python selects paths using the desktop, outside the sandbox.
let request;
Object.assign(window.trial, {
  async location() {
    return platform.dataLocation();
  },
  async select(mode) {
    request = {};
    const actions = {
      cancel: () => platform.openBoardFile(),
      async open() {
        // Let a portal read error reach the test instead of a short-lived toast.
        const file = await platform.openBoardFile();
        check(file, "file picker returned no file");
        await app.openBoardJson(file, file.json);
        return file.path;
      },
      copy: () => app.saveCopy(),
      async read() {
        const file = await platform.openBoardFile();
        const items = JSON.parse(file.json).items;
        return { path: file.path, count: items.length, last: items.at(-1).text };
      },
      async png() {
        const png = await new Promise(resolve => app.renderer.main.toBlob(resolve));
        return platform.saveExportFile("Paper.png", new Uint8Array(await png.arrayBuffer()), "png");
      },
    };
    // Return control before the native dialog can block the WebView.
    setTimeout(async () => {
      try { request.value = await actions[mode](); }
      catch (error) { request.error = String(error); }
      request.done = true;
    }, 50);
  },
  async picked() {
    await wait(() => request.done, "picker result");
    check(!request.error, request.error);
    return request.value;
  },
  async accept() {
    await wait(() => button("Open in new tab"), "receive the Windows handoff");
    check(q(".handoff-receipt strong").textContent === "408B-4988-E0CF", "Windows file code");
    button("Open in new tab").click();
    await wait(() => editor.items.length === 137 && !app.switching && !app.ui.dialog.open, "open checked copy");
    check(editor.items.at(-1).text === "The last edit survives", "missing Windows note");
    check(await app.flushAll(), "write incoming board");
    return app.tabs.active;
  },
  async editCopy() {
    addNote("Back from Linux");
    check(await app.flushAll(), "save edit");
    const saved = await platform.loadWorkspace(app.tabs.active);
    check(JSON.parse(saved.main).items.at(-1).text === "Back from Linux", "missing Linux note");
    await platform.snapshotBackup(saved.main, "manual", app.tabs.active);
    return board(138);
  },
  async restored(id) {
    check(app.tabs.active === id && app.tabs.tabs.length === 2, "lost active tab");
    check(editor.items.at(-1).text === "Back from Linux", "lost Linux edit");
    check(await app.flushAll(), "save after recovery");
    return board(138);
  },
  async startReturn() {
    app.deviceHandoff();
    await wait(() => button("Save a handoff"), "create return copy");
    setTimeout(() => button("Save a handoff").click(), 50);
  },
  async receipt() {
    await wait(() => q(".handoff-receipt strong"), "confirm exported copy");
    check(q(".handoff h3").innerText === "Saved and checked", "handoff readback");
    const code = q(".handoff-receipt strong").textContent;
    button("Done").click();
    return code;
  },
  async guestEdit() {
    addNote("Saved inside the Flatpak");
    check(await app.flushAll(), "save in guest");
  },
  async guestRestart() {
    check(editor.items.at(-1).text === "Saved inside the Flatpak", "guest restart");
    return board(137);
  },
});
