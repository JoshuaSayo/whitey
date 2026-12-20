// Test-only steps sent by WebKitWebDriver. This file is never bundled in Whitey.
const { out, full, boards } = arguments[0];
const q = selector => document.querySelector(selector);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const tick = () => new Promise(resolve => requestAnimationFrame(() => resolve()));
let app, editor, platform;
function check(ok, what) {
  if (!ok) throw Error(what);
}
async function wait(check, what, seconds = 20) {
  const end = performance.now() + seconds * 1000;
  while (performance.now() < end) {
    if (check()) return;
    await sleep(50);
  }
  throw Error(what + " " + (q("dialog[open]")?.innerText ?? "").slice(-450));
}
function button(label) {
  return [...document.querySelectorAll("dialog[open] button:enabled")].find(b => b.textContent.trim() === label);
}
function content(canvas) {
  const { width, height } = canvas;
  const image = canvas.getContext("2d").getImageData(0, 0, width, height);
  const pixels = new Uint32Array(image.data.buffer);
  const ink = new Set();
  for (let i = 0; i < pixels.length; i += 19) ink.add(pixels[i]);
  check(ink.size > 20, "blank or missing artwork");
  return ink.size;
}
async function board(count) {
  check(editor.items.length === count, "expected " + count + " items");
  await document.fonts.ready;
  const pictures = [...new Set(editor.items.flatMap(i => [i.src, i.photo, i.preview]).filter(Boolean))];
  check(pictures.length === 5, "missing board attachment");
  await app.assets.whenLoaded(pictures);
  check(pictures.every(name => app.assets.bitmap(name)), "missing pictures");
  await tick();
  const r = app.renderer;
  const v = editor.view;
  const ms = [];
  for (let i = -10; i < 260; i++) {
    editor.setView({ ...v, x: v.x + (i % 80) * 2 });
    // Editor batches view notifications in a microtask. Wait for that
    // notification before reading the time for this frame.
    await Promise.resolve();
    check(r.mainDirty, "pan did not invalidate the canvas");
    r.renderNow();
    if (i >= 0) ms.push(r.lastRenderMs);
    if (i % 20 === 0) await tick();
  }
  editor.setView(v);
  await tick();
  ms.sort((a, b) => a - b);
  return { colors: content(r.main), pictures: pictures.length, renderP95Ms: ms[246], samples: ms.length };
}

function addNote(text) {
  const note = { type: "note", id: "qa-retry", text, x: 80, y: 160, w: 175, h: 152,
    color: "#fff1a6", fontSize: 19 };
  editor.commit([...editor.items, note], "New note");
}

// A local one-page sheet. Generate a real xref and use the canvas drop path.
function sheet() {
  const page = "0.2 0.3 0.8 rg 10 80 180 100 re f";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 300] /Resources << >> /Contents 4 0 R >>",
    "<< /Length " + page.length + " >>\nstream\n" + page + "\nendstream",
  ];
  let pdf = "%PDF-1.4\n";
  const entries = objects.map((body, i) => {
    const at = pdf.length;
    pdf += i+1 + " 0 obj\n" + body + "\nendobj\n";
    return String(at).padStart(10, "0") + " 00000 n \n";
  });
  pdf += "xref\n0 5\n0000000000 65535 f \n" + entries.join("") +
    "trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n" + pdf.length + "\n%%EOF\n";
  return new File([pdf], "Study.pdf", { type: "application/pdf" });
}

window.trial = {
  async ready() {
    await wait(() => window.whitey?.editor.items.length && !window.whitey.editor.readOnly, "editable board");
    app = window.whitey;
    ({ editor, platform } = app);
    check(platform.kind === "tauri" && !platform.mobile, "native desktop");
    check(!platform.canAutostart() && !app.canCheckForUpdates(), "Windows integration shown on Linux");
    const ink = await platform.inkStatus();
    check(!ink.available && ink.reason === "unsupported", "unexpected recognition response");
    return { version: await platform.appVersion(), recognition: ink.reason, viewport: [innerWidth, innerHeight] };
  },
  async night(overview = false) {
    const metrics = await board(136);
    // Check the actual WebKit system font at a scale where all six headings
    // and both rows fit. Clipping differs between the Linux and Windows fonts.
    const saved = editor.view;
    // Center the gallery capture between the toolbar and zoom control.
    editor.setView(overview ? { x: -240, y: -850, zoom: 0.262 } : { x: -320, y: -660, zoom: 0.24 });
    await tick();
    await tick();
    const labels = [...document.querySelectorAll(".semantic-titles span")];
    check(labels.length === 6, "missing Night Class frame");
    for (const label of labels) {
      check(label.scrollWidth <= label.clientWidth + 1, "truncated frame title " + label.innerText);
    }
    if (overview) check(await app.flushAll(), "save the overview");
    else editor.setView(saved);
    await tick();
    return { ...metrics, completeTitles: labels.length };
  },
  async paper() {
    const name = "Whitey-Paper-Flight.whitey", path = boards + "/" + name;
    check(await app.openBoardJson({ name, path }, await platform.readBoardFile(path)), "open Paper Flight");
    return board(48);
  },
  async pose(figure) {
    if (figure === "hand") app.poses();
    await wait(() => q(".pose-stage canvas"), "pose view");
    q('[data-figure="' + figure + '"]').click();
    // The gallery paints one tile per frame. Wait for the whole set.
    await wait(() => {
      const tiles = document.querySelectorAll("dialog[open] [data-preset] img, dialog[open] [data-pair] img");
      return tiles.length && [...tiles].every(img => img.complete && img.naturalWidth > 0);
    }, figure + " gallery");
    await tick();
    return content(q(".pose-stage canvas"));
  },
  async record() {
    app.ui.dialog.close();
    await app.createBoard("blank");
    check(editor.items.length === 0 && app.tabs.tabs.length === 3, "new blank board");
    await app.recording.open(app.tabs.active);
    app.recording.start();
    editor.setTool("pen");
    await tick();
  },
  async replay() {
    await wait(() => editor.items.some(i => i.type === "stroke"), "native pen stroke");
    addNote("Sketch");
    app.recording.pause();
    // Only choose the QA directory. The encoder, IPC and writer stay real.
    platform.saveExportFile = async (_name, bytes, kind) => {
      const path = out + "/test." + kind;
      await window.__TAURI_INTERNALS__.invoke("write_export_file", bytes, { headers: { "x-path": encodeURIComponent(path) } });
      return path;
    };
    app.openReplay();
    await wait(() => q(".save-replay:enabled"), "recording and codec probe");
    return [...q('[aria-label="Format"]').options].map(o => o.value);
  },
  async exportClip(kind) {
    const select = q('select[aria-label="Format"]');
    select.value = kind;
    select.dispatchEvent(new Event("change"));
    const size = q('select[aria-label="Resolution"]');
    size.selectedIndex = 0;
    size.dispatchEvent(new Event("change"));
    q(".save-replay").click();
    await wait(() => q(".replay-status").innerText.endsWith("/test." + kind), "video export " + kind, 65);
    return kind;
  },
  async paste() {
    q(".replay-close").click();
    await tick();
    window.focus();
  },
  async drop() {
    await wait(() => editor.items.some(i => i.type === "image"), "native image paste");
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(sheet());
    q("#stage").dispatchEvent(new DragEvent("drop", { dataTransfer, clientX: 300, clientY: 300, bubbles: true, cancelable: true }));
    await wait(() => button("Add 1 page"), "dropped PDF");
    button("Add 1 page").click();
    await wait(() => !app.ui.dialog.open && editor.items.some(i => i.frame), "PDF insertion");
    app.reviewPages();
    await wait(() => q('[aria-label="Mark up Page 1"]'), "PDF review");
    q('[aria-label="Mark up Page 1"]').click();
    await wait(() => editor.annotationFrame, "annotation mode");
    await tick();
    await tick();
  },
  async annotated() {
    await wait(() => editor.items.some(i => i.type === "stroke" && i.highlight && i.frameId === editor.annotationFrame),
      "attached highlighter mark");
    check(await app.flushAll(), "save annotated page");
    return content(app.renderer.main);
  },
  async capacity() {
    const write = json => window.__TAURI_INTERNALS__.invoke("write_board_file", { path: full + "/original.whitey", json });
    await write("intact");
    let error;
    try { await write("1".repeat(3 * 1024 * 1024)); }
    catch (e) { error = String(e); }
    check(/No space left|os error 28/i.test(error), "expected a real full disk, got " + error);
    return error;
  },
  async primary() {
    app.pageReview.dismiss();
    await app.switchTab("main");
    check(await app.flushAll(), "save before denying writes");
  },
  async denied() {
    addNote("After retry");
    check(!await app.flushAll() && app.autosaver.isDirty, "failed save did not stay dirty");
  },
  async stay() {
    await wait(() => button("Keep open"), "desktop close protection");
    check(q("dialog[open]").innerText.includes("could not save"), "no visible write warning");
    return q("dialog[open]").innerText;
  },
  async retry() {
    button("Keep open").click();
    await tick();
    check(await app.flushAll(), "save after regaining access");
    const saved = await platform.loadWorkspace("main");
    check(JSON.parse(saved.main).items.at(-1).text === "After retry", "latest edit lost");
    await platform.snapshotBackup(saved.main, "manual", "main");
  },
  async recovered() {
    check(editor.items.at(-1).text === "After retry", "backup missing last edit");
    check(app.tabs.tabs.length === 3, "lost tabs on restart");
    await board(137);
    check(await app.flushAll(), "save restored backup");
    const tab = app.tabs.tabs.at(-1);
    await app.switchTab(tab.id);
    check(editor.items.some(i => i.type === "stroke" && i.highlight && i.frameId), "missing PDF markup after restart");
    check(editor.items.filter(i => i.type === "image").length === 2, "missing page or paste");
    await app.switchTab("main");
    check(await app.flushAll(), "resume main board");
  },
  async handoff() {
    // Substitute the chooser only. Device handoff must verify its own readback.
    platform.saveBoardFileAs = async (json, name) => {
      check(!name.includes("/"), "unexpected path");
      const path = out + "/" + name;
      await window.__TAURI_INTERNALS__.invoke("write_board_file", { path, json });
      return { path, name };
    };
    app.deviceHandoff();
    await wait(() => button("Save a handoff"), "prepare copy");
    button("Save a handoff").click();
    await wait(() => q(".handoff-receipt strong"), "checked handoff readback");
    check(q(".handoff h3").innerText === "Saved and checked", "file readback not confirmed");
    const code = q(".handoff-receipt strong").textContent;
    button("Done").click();
    await tick();
    return code;
  },
};
