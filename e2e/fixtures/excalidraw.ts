// A small drawing in Excalidraw's file format, written by hand for these tests.
const base = {
  angle: 0, strokeColor: "#1e1e1e", backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 2, strokeStyle: "solid",
  roughness: 1, opacity: 100, groupIds: [], frameId: null, roundness: null, seed: 7, isDeleted: false, boundElements: [], link: null, locked: false,
};
const el = (type: string, id: string, x: number, y: number, width: number, height: number, more: object = {}) => ({ ...base, type, id, x, y, width, height, ...more });
const words = (id: string, x: number, y: number, text: string, more: object = {}) =>
  el("text", id, x, y, text.length * 10, 25, { text, originalText: text, fontSize: 20, fontFamily: 5, textAlign: "center", verticalAlign: "middle", containerId: null, lineHeight: 1.25, ...more });
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==";
const SVG = "data:image/svg+xml;base64," + btoa(`<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><script>window.hacked = 1</script><rect width="40" height="20" fill="tomato"/></svg>`);

export const drawing = {
  type: "excalidraw", version: 2, source: "https://excalidraw.com",
  appState: { viewBackgroundColor: "#fdf8f6", gridModeEnabled: true },
  files: { pic: { id: "pic", mimeType: "image/png", dataURL: PNG }, vector: { id: "vector", mimeType: "image/svg+xml", dataURL: SVG } },
  elements: [
    el("rectangle", "idea", 0, 0, 220, 110, { backgroundColor: "#ffec99", roundness: { type: 3 }, boundElements: [{ id: "ideaText", type: "text" }, { id: "go", type: "arrow" }] }),
    words("ideaText", 70, 42, "Opening", { containerId: "idea" }),
    el("ellipse", "end", 420, 0, 220, 110, { backgroundColor: "#a5d8ff", fillStyle: "hachure", boundElements: [{ id: "go", type: "arrow" }] }),
    el("arrow", "go", 225, 55, 190, 0, {
      points: [[0, 0], [190, 0]], startArrowhead: null, endArrowhead: "arrow",
      startBinding: { elementId: "idea", focus: 0, gap: 5 }, endBinding: { elementId: "end", focus: 0, gap: 5 },
    }),
    el("line", "leaf", 60, 200, 160, 120, { backgroundColor: "#2f9e44", roundness: { type: 2 }, points: [[0, 60], [80, 0], [160, 60], [80, 120], [0, 60]] }),
    el("diamond", "choice", 300, 190, 140, 140, { roughness: 0, strokeColor: "transparent", backgroundColor: "#ffc9c9" }),
    el("freedraw", "ink", 500, 200, 100, 60, { points: [[0, 0], [40, 60], [100, 20]], pressures: [0.2, 0.6, 0.4], simulatePressure: false }),
    el("image", "photo", 0, 360, 120, 120, { fileId: "pic" }),
    el("image", "badge", 160, 360, 160, 80, { fileId: "vector" }),
    el("image", "gone", 360, 360, 80, 80, { fileId: "missing" }),
    words("note", 0, 500, "To the station", { link: "https://example.com/" }),
    el("rectangle", "old", 0, 0, 10, 10, { isDeleted: true }),
    el("magicframe", "odd", 700, 0, 100, 100),
    el("hologram", "future", 700, 200, 100, 100),
  ],
};

export const library = {
  type: "excalidrawlib", version: 2, source: "https://excalidraw.com",
  libraryItems: [
    { id: "a", status: "published", created: 1, name: "Leaf", elements: [drawing.elements[4], drawing.elements[6]] },
    { id: "b", status: "published", created: 1, name: "Box", elements: [el("rectangle", "box", 0, 0, 80, 60, { backgroundColor: "#ffec99" })] },
    { id: "c", status: "published", created: 1, elements: [el("ellipse", "dot", 0, 0, 40, 40)] },
    { id: "d", status: "published", created: 1, name: "Nothing", elements: [] },
  ],
};
