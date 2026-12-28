// Original icon set for Whitey, drawn for this project (24x24, colored with a
// dark outline). They take visual cues from the clarity of the Xournal++ color
// icon theme but share no artwork with it; see docs/ICONS.md for why.

const O = "#3b3833"; // outline
const svg = (body: string) =>
  `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

function mapIcon(path: string, dots: number[][]): string {
  return svg(`<path d="${path}" stroke="#6650b9" stroke-width="1.7"/>` +
    dots.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i ? 2.55 : 3.25}" fill="${["#ffe184", "#ffa6ae", "#97dcc0", "#aeabff"][i]}" stroke="#473960" stroke-width="1.3"/>`).join(""));
}

const balanced = mapIcon("M4 5Q5 12 12 12T20 5M12 12Q19 12 20 19", [[12,12],[4,5],[20,5],[20,19]]);
export const ICONS = {
  boardFrame: svg('<rect x="2" y="4" width="20" height="16" rx="3" fill="#f1ebff" stroke="#59449e" stroke-width="1.7"/><path d="M3 10h18M7 7h6" stroke="#674dc0" stroke-width="1.5"/><rect x="6" y="12" width="5" height="5" rx="1" fill="#ffce60"/><path d="M14 13h4m-4 3h3" stroke="#6c59ad" stroke-width="1.5"/>'),
  tidy: svg('<g stroke="#493c64" stroke-width="1.45"><rect x="3" y="3" width="8" height="8" rx="2" fill="#ffc4b6"/><rect x="14" y="3" width="7" height="8" rx="2" fill="#ffdf86"/><rect x="3" y="14" width="8" height="7" rx="2" fill="#c2afea"/><rect x="14" y="14" width="7" height="7" rx="2" fill="#9ddac8"/></g>'),
  pose: svg(`<g stroke="#42384b" stroke-width="1.6"><circle cx="12" cy="4" r="2.6" fill="#ffdd93"/><path d="M5 8l7 2 6-3 2-4M12 9v5l5 2 2 5m-7-7-4 3-4 3" stroke-width="2.2"/><path d="M9 9l6-1-1 6h-4z" fill="#b1a3ff"/><circle cx="5" cy="8" r="1.8" fill="#ffadad"/><circle cx="17" cy="16" r="1.8" fill="#9fdfd0"/></g>`),
  dialogue: svg(`<g stroke="${O}" stroke-width="1.65"><path fill="#bfadff" d="M8 8h10q4 0 4 5t-4 5l1 4-6-4H8q-4 0-4-5t4-5Z"/><path fill="#fff3c9" d="M7 3h7q5 0 5 5t-5 6h-4l-6 4 1-5Q1 12 2 7q1-4 5-4Z"/><path d="M7 9h.1M10 9h.1M13 9h.1"/></g>`),
  brainDump: svg(`<rect x="3" y="4" width="8" height="16" rx="2" fill="#cfe5fb" stroke="${O}" stroke-width="1.6"/><path d="M5.3 8.5h3.4M5.3 12h3.4M5.3 15.5h3.4" stroke="${O}" stroke-width="1.5"/><path d="M21 5.5h-6M21 12h-6M21 18.5h-6" stroke="#ee8427" stroke-width="2.2"/><path d="M15.6 9.8L13.4 12l2.2 2.2" stroke="#ee8427" stroke-width="1.8"/>`),
  continuePattern: svg(`<circle cx="4.5" cy="12" r="2.8" fill="#b6a5f2" stroke="${O}" stroke-width="1.5"/><circle cx="12" cy="12" r="2.8" fill="#b6a5f2" stroke="${O}" stroke-width="1.5"/><circle cx="19.5" cy="12" r="2.8" stroke="${O}" stroke-width="1.5" stroke-dasharray="1.8 1.8"/>`),
  bell: svg(`<path d="M12 4a5.5 5.5 0 0 0-5.5 5.5c0 4-1.5 5.5-2.5 6.5h16c-1-1-2.5-2.5-2.5-6.5A5.5 5.5 0 0 0 12 4z" fill="#fff1a6" stroke="${O}" stroke-width="1.6"/><path d="M10 18.8a2 2 0 0 0 4 0M12 2.5V4" stroke="${O}" stroke-width="1.6"/>`),
  inkText: svg('<path d="M2 14q5-13 6-9t-5 9q-2 6 5-2t-1 5l5-3" stroke="#7859cf" stroke-width="2"/><path d="M12 8V5h10v3M17 5v14m-3 0h6" stroke="#3b3833" stroke-width="2.2"/><path d="M2 20q5-2 9-1" stroke="#eda144" stroke-width="2"/>'),
  equation: svg(`<rect x="3" y="4" width="18" height="16" rx="2.5" fill="#fffdf8" stroke="${O}" stroke-width="1.6"/><path d="M6.5 13l1.6-.6 1.9 4L12.2 8h5.3" stroke="#6650b9" stroke-width="1.7"/><path d="M13.6 11.6l3.6 4.6M17.2 11.6l-3.6 4.6" stroke="${O}" stroke-width="1.5"/>`),
  table: svg(`<rect x="3" y="4" width="18" height="16" rx="2.5" fill="#fffdf8" stroke="${O}" stroke-width="1.6"/><path d="M3 9.4V6.5A2.5 2.5 0 0 1 5.5 4h13A2.5 2.5 0 0 1 21 6.5v2.9z" fill="#b6a5f2" stroke="${O}" stroke-width="1.6"/><path d="M3 14.7h18M9 9.4V20M15 9.4V20" stroke="${O}" stroke-width="1.5"/>`),
  addRow: svg(`<rect x="3" y="3" width="18" height="9" rx="2" fill="#fffdf8" stroke="${O}" stroke-width="1.6"/><path d="M9 3v9M15 3v9" stroke="${O}" stroke-width="1.5"/><path d="M12 15.2v6.6M8.7 18.5h6.6" stroke="#3b9a5e" stroke-width="2.4"/>`),
  addColumn: svg(`<rect x="3" y="3" width="9" height="18" rx="2" fill="#fffdf8" stroke="${O}" stroke-width="1.6"/><path d="M3 9h9M3 15h9" stroke="${O}" stroke-width="1.5"/><path d="M18.5 8.7v6.6M15.2 12h6.6" stroke="#3b9a5e" stroke-width="2.4"/>`),
  cellStyle: svg(`<rect x="3" y="4" width="18" height="16" rx="2.5" fill="#fffdf8" stroke="${O}" stroke-width="1.6"/><path d="M3 12h9v8H5.5A2.5 2.5 0 0 1 3 17.5z" fill="#ffd8c4"/><path d="M12 4h6.5A2.5 2.5 0 0 1 21 6.5V12h-9z" fill="#cfe5fb"/><path d="M3 12h18M12 4v16" stroke="${O}" stroke-width="1.5"/>`),
  mindMap: balanced,
  balancedMap: balanced,
  rightMap: mapIcon("M5 12C13 12 10 4 19 4M5 12H19M5 12C13 12 10 20 19 20", [[5,12],[19,4],[19,12],[19,20]]),
  downMap: mapIcon("M12 5V19M4 19C4 10 12 13 12 5M20 19C20 10 12 13 12 5", [[12,5],[4,19],[12,19],[20,19]]),
  freeMap: mapIcon("M5 7L17 4L19 15L8 20L5 7", [[5,7],[17,4],[19,15],[8,20]]),
  listMap: svg('<path d="M9 5h12M12 12h9M9 19h12" stroke="#554196" stroke-width="2"/><path d="M4 5h.5M7 12h.5M4 19h.5" stroke="#d45e73" stroke-width="3"/>'),
  foldMap: svg('<path d="M4 6l8 5 8-5M4 18l8-5 8 5" stroke="#6650b9" stroke-width="2"/>'),
  expandMap: svg('<path d="M4 9l8-5 8 5M4 15l8 5 8-5" stroke="#6650b9" stroke-width="2"/>'),
  pen: svg(
    `<path d="M5 19l1.2-4.3L15.9 5a2 2 0 0 1 2.8 0l.3.3a2 2 0 0 1 0 2.8L9.3 17.8z" fill="#f5b83d" stroke="${O}" stroke-width="1.4"/>` +
      `<path d="M14.5 6.4l3.1 3.1" stroke="${O}" stroke-width="1.4"/>` +
      `<path d="M6.2 14.7l3.1 3.1L5 19z" fill="#f6dcb4" stroke="${O}" stroke-width="1.4"/>` +
      `<path d="M5 19l1.1-1.1" stroke="${O}" stroke-width="2"/>` +
      `<path d="M16.8 4.5l2.7 2.7" stroke="#e66a7a" stroke-width="2.6"/>`,
  ),
  eraser: svg(
    `<path d="M3.8 14.6l8.6-8.6a2 2 0 0 1 2.8 0l3.8 3.8a2 2 0 0 1 0 2.8l-6.4 6.4H8.4z" fill="#f4b9c1" stroke="${O}" stroke-width="1.4"/>` +
      `<path d="M3.8 14.6l4.6 4.4h4.2l2-2-6.2-6.4z" fill="#ec6f83" stroke="${O}" stroke-width="1.4"/>` +
      `<path d="M12.6 19H20" stroke="${O}" stroke-width="1.4"/>`,
  ),
  lasso: svg(
    `<ellipse cx="12.5" cy="9.5" rx="7.5" ry="5.2" stroke="#7466e8" stroke-width="2" stroke-dasharray="3 2.6"/>` +
      `<path d="M7.6 13.4c-1.3 1-1.6 2.6-.4 3.5 1.1.8 2.6.2 2.6-1.2 0-1.1-1.3-1.6-2.1-.9" stroke="${O}" stroke-width="1.4"/>` +
      `<path d="M7.4 16.8c-.6 1.4-1.6 2.5-3 3.2" stroke="${O}" stroke-width="1.4"/>`,
  ),
  rectSelect: svg(
    `<rect x="3.5" y="4.5" width="14.5" height="11" rx="1.6" fill="rgba(116,102,232,0.1)" stroke="#7466e8" stroke-width="2" stroke-dasharray="3 2.6"/>` +
      `<path d="M14.2 12.4l6.3 2.4-2.8 1.2 2.3 2.6-1.3 1.2-2.3-2.6-1.1 2.8z" fill="#fffdf8" stroke="${O}" stroke-width="1.3"/>`,
  ),
  releaseNotes: svg(
    `<path d="M6.5 3.8h8.2l3.8 3.8v12.6H6.5z" fill="#fde2b8" stroke="${O}" stroke-width="1.3"/>` +
      `<path d="M14.7 3.8v3.8h3.8" stroke="${O}" stroke-width="1.3"/>` +
      `<path d="M9.2 11.2h6.4M9.2 14.2h6.4M9.2 17.2h4" stroke="#c2662b" stroke-width="1.4"/>` +
      `<path d="M4.6 6.2l.6 1.3 1.3.6-1.3.6-.6 1.3-.6-1.3-1.3-.6 1.3-.6z" fill="#f5b83d" stroke="#d9a514" stroke-width=".8"/>`,
  ),
  hand: svg(
    `<path d="M8 12V6.2a1.4 1.4 0 0 1 2.8 0V11V4.8a1.4 1.4 0 0 1 2.8 0V11V5.8a1.4 1.4 0 0 1 2.8 0V12V8.6a1.4 1.4 0 0 1 2.8 0v5.6c0 3.9-2.7 6.8-6.4 6.8-2.4 0-3.9-.9-5.2-2.6l-3-4a1.5 1.5 0 0 1 2.3-1.9L8 14z" fill="#f6d2ad" stroke="${O}" stroke-width="1.35"/>`,
  ),
  diamond: svg(`<path d="M12 2.7 22 12 12 21.3 2 12Z" stroke="#6454b2" stroke-width="1.7" fill="#d9ceff"/>`),
  triangle: svg(`<path d="M12 3 22 20H2Z" stroke="#af6a24" stroke-width="1.7" fill="#ffda88"/>`),
  rect: svg(`<rect x="4" y="5.5" width="16" height="13" rx="2.2" fill="#a9c9f3" stroke="#2f6fc2" stroke-width="1.6"/>`),
  ellipse: svg(`<ellipse cx="12" cy="12" rx="8.5" ry="6.5" fill="#bfe3c9" stroke="#2f8a52" stroke-width="1.6"/>`),
  line: svg(`<path d="M5 19L19 5" stroke="#3b3833" stroke-width="2"/><circle cx="5" cy="19" r="1.6" fill="${O}"/><circle cx="19" cy="5" r="1.6" fill="${O}"/>`),
  connector: svg(`<path d="M5 17h6a2 2 0 0 0 2-2V9a2 2 0 0 1 2-2h6m-4-4 4 4-4 4" stroke="#674cd8" stroke-width="2.25"/><circle cx="5" cy="17" r="3" fill="#ffdb72" stroke="#493489" stroke-width="1.7"/>`),
  arrow: svg(`<path d="M5 19L18.5 5.5" stroke="#d9435a" stroke-width="2"/><path d="M11.5 5.2h7.3v7.3" stroke="#d9435a" stroke-width="2"/>`),
  note: svg(
    `<path d="M5 4.5h14v10.2L14.2 19.5H5z" fill="#ffe57a" stroke="${O}" stroke-width="1.4"/>` +
      `<path d="M14.2 19.5v-4.8H19" fill="#f2c94c" stroke="${O}" stroke-width="1.4"/>` +
      `<path d="M8 9h8M8 12h5" stroke="#b58a1c" stroke-width="1.4"/>`,
  ),
  undo: svg(
    `<path d="M9.5 6L4.5 10.5l5 4.5" fill="#f3b23c" stroke="${O}" stroke-width="1.4"/>` +
      `<path d="M5 10.5h8.5a5.5 5.5 0 0 1 0 11H10" stroke="#f3b23c" stroke-width="3.2"/>` +
      `<path d="M5 10.5h8.5a5.5 5.5 0 0 1 0 11H10" stroke="${O}" stroke-width="0.9" stroke-opacity=".35"/>`,
  ),
  redo: svg(
    `<path d="M14.5 6l5 4.5-5 4.5" fill="#7cc36b" stroke="${O}" stroke-width="1.4"/>` +
      `<path d="M19 10.5h-8.5a5.5 5.5 0 0 0 0 11H14" stroke="#7cc36b" stroke-width="3.2"/>` +
      `<path d="M19 10.5h-8.5a5.5 5.5 0 0 0 0 11H14" stroke="${O}" stroke-width="0.9" stroke-opacity=".35"/>`,
  ),
  fit: svg(
    `<rect x="7.5" y="7.5" width="9" height="9" rx="1.5" fill="#fde7d3" stroke="${O}" stroke-width="1.2"/>` +
      `<path d="M4 8.5V4h4.5M15.5 4H20v4.5M20 15.5V20h-4.5M8.5 20H4v-4.5" stroke="#ee7d2d" stroke-width="2"/>`,
  ),
  pin: svg(
    `<path d="M9 3.8h6l-.9 5.2 3.4 3.2v1.6H6.5v-1.6L9.9 9z" fill="#ec5a6e" stroke="${O}" stroke-width="1.4"/>` +
      `<path d="M12 13.8V20.5" stroke="${O}" stroke-width="1.6"/>`,
  ),
  pinOff: svg(
    `<g transform="rotate(35 12 12)"><path d="M9 3.8h6l-.9 5.2 3.4 3.2v1.6H6.5v-1.6L9.9 9z" fill="#fff" stroke="${O}" stroke-width="1.4"/>` +
      `<path d="M12 13.8V20.5" stroke="${O}" stroke-width="1.6"/></g>`,
  ),
  menu: svg(`<path d="M5 7h14M5 12h14M5 17h14" stroke="${O}" stroke-width="1.8"/>`),
  repeat: svg(
    ["4 4 #ffc4b6", "14 4 #ffdf86", "4 14 #ffdf86", "14 14 #c2afea"]
      .map((p) => p.split(" "))
      .map(([x, y, fill]) => `<path d="M${Number(x) + 3} ${y}l3 3-3 3-3-3z" fill="${fill}" stroke="${O}" stroke-width="1.3"/>`)
      .join(""),
  ),
  group: svg(
    `<rect x="3.5" y="3.5" width="17" height="17" rx="2.5" stroke="#7466e8" stroke-width="1.5" stroke-dasharray="3 2.4"/>` +
      `<rect x="6.5" y="7" width="6" height="5" rx="1" fill="#a9c9f3" stroke="${O}" stroke-width="1.2"/>` +
      `<rect x="11" y="12" width="6.5" height="5" rx="1" fill="#ffe57a" stroke="${O}" stroke-width="1.2"/>`,
  ),
  ungroup: svg(
    `<rect x="3.5" y="4" width="8" height="7" rx="1.3" fill="#a9c9f3" stroke="${O}" stroke-width="1.2"/>` +
      `<rect x="12.5" y="13" width="8" height="7" rx="1.3" fill="#ffe57a" stroke="${O}" stroke-width="1.2"/>` +
      `<path d="M14 6.5h5v4M10 17.5H5v-4" stroke="#7466e8" stroke-width="1.5" stroke-dasharray="2.4 2"/>`,
  ),
  front: svg(
    `<rect x="3.5" y="3.5" width="10" height="10" rx="1.5" fill="#e9e5dc" stroke="${O}" stroke-width="1.2"/>` +
      `<rect x="10" y="10" width="10.5" height="10.5" rx="1.5" fill="#8fb8ef" stroke="${O}" stroke-width="1.4"/>`,
  ),
  back: svg(
    `<rect x="10" y="10" width="10.5" height="10.5" rx="1.5" fill="#e9e5dc" stroke="${O}" stroke-width="1.2"/>` +
      `<rect x="3.5" y="3.5" width="10" height="10" rx="1.5" fill="#8fb8ef" stroke="${O}" stroke-width="1.4" stroke-dasharray="2.5 1.8"/>`,
  ),
  duplicate: svg(
    `<rect x="4" y="4" width="11" height="11" rx="2" fill="#efeae1" stroke="${O}" stroke-width="1.3"/>` +
      `<rect x="9" y="9" width="11" height="11" rx="2" fill="#fff" stroke="${O}" stroke-width="1.3"/>` +
      `<path d="M14.5 12v5M12 14.5h5" stroke="#3b9a5e" stroke-width="1.6"/>`,
  ),
  trash: svg(
    `<path d="M6 7.5h12l-1 12a1.6 1.6 0 0 1-1.6 1.5H8.6A1.6 1.6 0 0 1 7 19.5z" fill="#f4c6cc" stroke="${O}" stroke-width="1.35"/>` +
      `<path d="M4.5 7.5h15M9.5 7.5V5h5v2.5M10 11v6M14 11v6" stroke="${O}" stroke-width="1.35"/>`,
  ),
  save: svg(
    `<path d="M5 4h11.5L20 7.5V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z" fill="#5b93dd" stroke="${O}" stroke-width="1.3"/>` +
      `<rect x="7.5" y="4" width="8" height="5" fill="#eef3fb" stroke="${O}" stroke-width="1.1"/>` +
      `<rect x="7" y="12.5" width="10" height="7.5" rx=".8" fill="#fff" stroke="${O}" stroke-width="1.1"/>`,
  ),
  open: svg(
    `<path d="M3.5 7a1.5 1.5 0 0 1 1.5-1.5h4.2l2 2H19a1.5 1.5 0 0 1 1.5 1.5v8.5A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5z" fill="#f2c14e" stroke="${O}" stroke-width="1.3"/>` +
      `<path d="M3.5 10.5h17" stroke="${O}" stroke-width="1.1" stroke-opacity=".5"/>`,
  ),
  backup: svg(
    `<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3" stroke="${O}" stroke-width="1.5"/>` +
      `<path d="M4 4.5v4h4" stroke="${O}" stroke-width="1.5"/>` +
      `<circle cx="12" cy="12" r="5.2" fill="#d6ecff"/>` +
      `<path d="M12 8.8V12l2.4 1.6" stroke="#2e7bd6" stroke-width="1.7"/>`,
  ),
  update: svg(
    `<circle cx="12" cy="12" r="8.5" fill="#cfeedc" stroke="${O}" stroke-width="1.3"/>` +
      `<path d="M12 7v8M8.6 11.8L12 15.2l3.4-3.4" stroke="#2f8a52" stroke-width="1.9"/>`,
  ),
  settings: svg(
    `<path d="M5 7h14M5 12h14M5 17h14" stroke="${O}" stroke-width="1.4"/>` +
      `<circle cx="9" cy="7" r="2.2" fill="#c9c1ff" stroke="${O}" stroke-width="1.3"/>` +
      `<circle cx="15.5" cy="12" r="2.2" fill="#ffc8d2" stroke="${O}" stroke-width="1.3"/>` +
      `<circle cx="8" cy="17" r="2.2" fill="#bfe8cf" stroke="${O}" stroke-width="1.3"/>`,
  ),
  reset: svg(
    `<path d="M5.5 12a6.5 6.5 0 1 0 2-4.7" stroke="${O}" stroke-width="1.5"/>` +
      `<path d="M5 4.5v3.6h3.6" stroke="#7466e8" stroke-width="1.7"/>`,
  ),
  plus: svg(`<path d="M12 6v12M6 12h12" stroke="${O}" stroke-width="1.7"/>`),
  saveClock: svg(
    `<circle cx="12" cy="12.5" r="7.5" fill="#d9f0e2" stroke="${O}" stroke-width="1.4"/>` +
      `<path d="M12 8.5v4.2l2.8 1.8" stroke="#3b9a5e" stroke-width="1.7"/>`,
  ),
  keyboard: svg(
    `<rect x="3" y="6.5" width="18" height="11" rx="2" fill="#f1ede6" stroke="${O}" stroke-width="1.3"/>` +
      `<path d="M6.5 10h1M10 10h1M13.5 10h1M17 10h.5M6.5 13.5h1M9.5 13.5h5M17 13.5h.5" stroke="${O}" stroke-width="1.5"/>`,
  ),
  // A sunrise over the horizon: Whitey opens with the computer.
  power: svg(
    `<path d="M3.5 17.5h17" stroke="${O}" stroke-width="1.5"/>` +
      `<path d="M7 17.5a5 5 0 0 1 10 0z" fill="#ffe1a6" stroke="${O}" stroke-width="1.3"/>` +
      `<path d="M12 4.5v3M5.2 8.2l2 2M18.8 8.2l-2 2" stroke="#e08a1e" stroke-width="1.6"/>`,
  ),
  info: svg(
    `<circle cx="12" cy="12" r="8.5" fill="#e4dafb" stroke="${O}" stroke-width="1.3"/>` +
      `<path d="M12 11v5.5M12 7.8v.2" stroke="${O}" stroke-width="2"/>`,
  ),
  layers: svg(
    `<path d="M12 13.8l8.2-4.1L12 5.6 3.8 9.7z" fill="#cfe5fb" stroke="${O}" stroke-width="1.3"/>` +
      `<path d="M5.6 12.6L3.8 13.5 12 17.6l8.2-4.1-1.8-.9" fill="#fff1a6" stroke="${O}" stroke-width="1.3"/>` +
      `<path d="M5.6 16.4l-1.8.9L12 21.4l8.2-4.1-1.8-.9" stroke="#7466e8" stroke-width="1.4"/>`,
  ),
  pdf: svg(
    `<path d="M5 2.8h9l5 5v12.6a1 1 0 0 1-1 1H5z" fill="#fff7eb" stroke="${O}" stroke-width="1.4"/>` +
      `<path d="M14 3v5h5" fill="#ffc3b7" stroke="${O}" stroke-width="1.3"/>` +
      `<path d="M8 17c3-3 4.8-9.2 3-9.2S12.4 15 16 15s-4.4-3.4-8 2Z" stroke="#d84c55" stroke-width="1.35"/>`,
  ),
  picture: svg(
    `<rect x="3.5" y="5" width="17" height="14" rx="2.2" fill="#cfe5fb" stroke="${O}" stroke-width="1.3"/>` +
      `<path d="M4 17.5l5.2-5.4 3.6 3.7 2.4-2.4 4.6 4.6" fill="#bfe3c9" stroke="#2f8a52" stroke-width="1.3"/>` +
      `<circle cx="15.8" cy="9.4" r="1.7" fill="#ffd56b" stroke="#d9a514" stroke-width="1.1"/>`,
  ),
  text: svg(
    `<rect x="3.5" y="4" width="17" height="16" rx="2.4" fill="#fff1a6" stroke="${O}" stroke-width="1.3"/>` +
      `<path d="M8 8.2h8M12 8.2v8.3" stroke="${O}" stroke-width="2"/>`,
  ),
  bold: svg(`<path d="M7.5 5h5.2a3.4 3.4 0 0 1 0 6.8H7.5zM7.5 11.8h6a3.6 3.6 0 0 1 0 7.2h-6z" stroke="${O}" stroke-width="2.2"/>`),
  italic: svg(`<path d="M10.5 5h7M6.5 19h7M14 5l-4 14" stroke="${O}" stroke-width="1.8"/>`),
  alignLeft: svg(`<path d="M4.5 6.5h15M4.5 10.2h9.5M4.5 13.8h15M4.5 17.5h9.5" stroke="${O}" stroke-width="1.8"/>`),
  alignCenter: svg(`<path d="M4.5 6.5h15M7.2 10.2h9.6M4.5 13.8h15M7.2 17.5h9.6" stroke="${O}" stroke-width="1.8"/>`),
  alignRight: svg(`<path d="M4.5 6.5h15M10 10.2h9.5M4.5 13.8h15M10 17.5h9.5" stroke="${O}" stroke-width="1.8"/>`),
  dragHandle: svg(
    `<circle cx="9" cy="7" r="1.3" fill="${O}"/><circle cx="15" cy="7" r="1.3" fill="${O}"/>` +
      `<circle cx="9" cy="12" r="1.3" fill="${O}"/><circle cx="15" cy="12" r="1.3" fill="${O}"/>` +
      `<circle cx="9" cy="17" r="1.3" fill="${O}"/><circle cx="15" cy="17" r="1.3" fill="${O}"/>`,
  ),
  help: svg(
    `<path d="M4.5 5.5c2.6-1 5-1 7.5.6v13.4c-2.5-1.6-4.9-1.6-7.5-.6z" fill="#cfe5fb" stroke="${O}" stroke-width="1.3"/>` +
      `<path d="M19.5 5.5c-2.6-1-5-1-7.5.6v13.4c2.5-1.6 4.9-1.6 7.5-.6z" fill="#fff1a6" stroke="${O}" stroke-width="1.3"/>` +
      `<path d="M14.6 9.4a1.6 1.6 0 1 1 2.2 1.5c-.5.2-.8.6-.8 1.1v.4M16 14.4v.1" stroke="#7466e8" stroke-width="1.4"/>`,
  ),
  tour: svg(
    `<path d="M12 3.5l1.9 5 5.1.3-4 3.2 1.4 5-4.4-2.8-4.4 2.8 1.4-5-4-3.2 5.1-.3z" fill="#ffe57a" stroke="${O}" stroke-width="1.3"/>` +
      `<path d="M19 17.5l.6 1.5 1.5.6-1.5.6-.6 1.5-.6-1.5-1.5-.6 1.5-.6zM5 3.5l.5 1.2 1.2.5-1.2.5L5 6.9l-.5-1.2-1.2-.5 1.2-.5z" fill="#7466e8"/>`,
  ),
  zoomIn: svg(`<path d="M12 6v12M6 12h12" stroke="${O}" stroke-width="1.8"/>`),
  zoomOut: svg(`<path d="M6 12h12" stroke="${O}" stroke-width="1.8"/>`),
  chevron: `<svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true"><path d="M2.5 4l2.5 2.5L7.5 4" fill="none" stroke="${O}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  fill: svg(
    `<rect x="4" y="5.5" width="16" height="13" rx="2.2" fill="#7466e8" fill-opacity=".25" stroke="#7466e8" stroke-width="1.6"/>`,
  ),
  /** A box drawn by hand: lines that overshoot, with pencil shading. */
  handDrawn: svg(
    `<path d="M7.5 15.5l5.5-7M11 17l6-8" stroke="#7466e8" stroke-opacity=".45" stroke-width="1.4"/>` +
      `<path d="M3.6 6.6c5-.9 11-.8 16.9-.4M19.6 4.8c.5 4.6.3 9.2.1 14M20.7 18.2c-5.6.7-11 .5-16.6.1M4.7 19.6c-.7-4.6-.3-9.6.1-14.4" stroke="#7466e8" stroke-width="1.6"/>`,
  ),
  combine: svg(
    `<path d="M4 5.5h10.5v4.6A5.6 5.6 0 1 1 9.4 16H4Z" fill="#d9d3fa" stroke="${O}" stroke-width="1.6" stroke-linejoin="round"/>`,
  ),
  cutOut: svg(
    `<path d="M4 5.5h10.5v4A5.6 5.6 0 0 0 9 16H4Z" fill="#d9d3fa" stroke="${O}" stroke-width="1.6" stroke-linejoin="round"/><circle cx="14.8" cy="14.6" r="5.2" stroke="${O}" stroke-width="1.3" stroke-dasharray="2 2.2"/>`,
  ),
  shadow: svg(
    `<rect x="7" y="8.5" width="14" height="12" rx="2.4" fill="#b9b2c4"/><rect x="3.8" y="4.5" width="14" height="12" rx="2.4" fill="#fffdf8" stroke="${O}" stroke-width="1.6"/>`,
  ),
  /** A picture with one part covered. */
  study: svg(
    `<rect x="3" y="5" width="18" height="14" rx="2.4" fill="#fffdf8" stroke="${O}" stroke-width="1.6"/><rect x="6" y="8" width="8" height="4" rx="1" fill="#f4c95d" stroke="${O}" stroke-width="1.2"/><path d="M6.5 15.5h11M17 10h1" stroke="${O}" stroke-width="1.6" stroke-linecap="round"/>`,
  ),
  playGif: svg(`<circle cx="12" cy="12" r="8.5" fill="#d9d3fa" stroke="${O}" stroke-width="1.6"/><path d="M10 8.4l5.6 3.6-5.6 3.6z" fill="${O}"/>`),
  stopGif: svg(`<circle cx="12" cy="12" r="8.5" fill="#d9d3fa" stroke="${O}" stroke-width="1.6"/><path d="M9.8 8.8v6.4M14.2 8.8v6.4" stroke="${O}" stroke-width="2" stroke-linecap="round"/>`),
  corners: svg(
    `<path d="M4.5 19V12A7.5 7.5 0 0 1 12 4.5h7" stroke="${O}" stroke-width="1.8" stroke-linecap="round"/><path d="M4.5 8.5v-4h4" stroke="#7466e8" stroke-width="1.6" stroke-linecap="round" stroke-dasharray="1.6 2.4"/>`,
  ),
  noFill: svg(`<rect x="4" y="5.5" width="16" height="13" rx="2.2" stroke="#7466e8" stroke-width="1.6"/>`),
  /** A paint roller: carries one item's look to another. */
  style: svg(
    `<rect x="4" y="4" width="13" height="5.6" rx="1.6" fill="#7466e8" fill-opacity=".25" stroke="#7466e8" stroke-width="1.6"/>` +
      `<path d="M17 6.8h2.6v5.4h-8.4v2.6" stroke="${O}" stroke-width="1.5"/><rect x="9.6" y="14.8" width="3.2" height="5.4" rx="1.1" fill="#fbf4e8" stroke="${O}" stroke-width="1.3"/>`,
  ),
  palette: svg(
    `<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.2 0 1.8-.8 1.8-1.7 0-1.3-1.1-1.7-1.1-2.8 0-1 .8-1.6 1.8-1.6h2.2c2.2 0 3.8-1.6 3.8-3.9C20.5 6.6 16.7 3.5 12 3.5z" fill="#fbf4e8" stroke="${O}" stroke-width="1.3"/>` +
      `<circle cx="8" cy="10" r="1.5" fill="#d9435a"/><circle cx="11.5" cy="7.3" r="1.5" fill="#ee8427"/><circle cx="15.5" cy="8.2" r="1.5" fill="#2e7bd6"/><circle cx="7.8" cy="14.2" r="1.5" fill="#3b9a5e"/>`,
  ),
  search: svg(
    `<circle cx="10.5" cy="10.5" r="6" fill="#eaf4ff" stroke="${O}" stroke-width="1.5"/>` +
      `<path d="M15 15l4.8 4.8" stroke="${O}" stroke-width="2"/>` +
      `<path d="M8 8.6a3 3 0 0 1 2.6-1.5" stroke="#7466e8" stroke-width="1.3"/>`,
  ),
  recent: svg(
    `<circle cx="12" cy="12" r="8" fill="#fff1a6" stroke="${O}" stroke-width="1.4"/>` +
      `<path d="M12 7.5V12l3 2" stroke="${O}" stroke-width="1.6"/>`,
  ),
  exportImage: svg(
    `<rect x="3.5" y="5" width="13" height="11" rx="2" fill="#d6ecdc" stroke="${O}" stroke-width="1.3"/>` +
      `<path d="M5.5 14l3-3.2 2.4 2.2 1.6-1.4 2 2.4" stroke="#3b9a5e" stroke-width="1.3"/>` +
      `<circle cx="13" cy="8.4" r="1.2" fill="#f5b83d"/>` +
      `<path d="M15.5 19.5h5M18 13v6.5M15.8 15.2L18 13l2.2 2.2" stroke="#7466e8" stroke-width="1.6"/>`,
  ),
  close: svg(`<path d="M7 7l10 10M17 7L7 17" stroke="${O}" stroke-width="1.8"/>`),
  rename: svg(
    `<path d="M14.6 5.4l3 3-8.4 8.4-3.9.9.9-3.9z" fill="#fff1a6" stroke="${O}" stroke-width="1.35"/>` +
      `<path d="M12.8 7.2l3 3M4.5 20h15" stroke="${O}" stroke-width="1.35"/>`,
  ),
  up: svg(`<path d="M7 14l5-5 5 5" stroke="${O}" stroke-width="1.8"/>`),
  down: svg(`<path d="M7 10l5 5 5-5" stroke="${O}" stroke-width="1.8"/>`),
  left: svg(`<path d="M14 7l-5 5 5 5" stroke="${O}" stroke-width="1.8"/>`),
  right: svg(`<path d="M10 7l5 5-5 5" stroke="${O}" stroke-width="1.8"/>`),
  highlighter: svg(
    `<path d="M4 20h9" stroke="#f5d43d" stroke-width="3.2" opacity=".9"/>` +
      `<path d="M7.4 15.6l-1.6 3h3.6l1.4-1.4z" fill="#f5d43d" stroke="${O}" stroke-width="1.3"/>` +
      `<path d="M7.4 15.6L16.6 4.8a1.8 1.8 0 0 1 2.6-.1l.8.8a1.8 1.8 0 0 1-.1 2.6L10.8 17.2z" fill="#fff6b8" stroke="${O}" stroke-width="1.35"/>` +
      `<path d="M9.2 13.6l2.7 2.6" stroke="${O}" stroke-width="1.35"/>`,
  ),
  minimap: svg(`<path fill="#b3ebcd" stroke="${O}" stroke-width="1.6" d="m3 5 6-2 6 3 6-2v15l-6 2-6-3-6 2Z"/>
    <path stroke="#558671" stroke-width="1.4" d="M9 4v13m6-10v13"/>
    <path fill="#ff9d86" stroke="${O}" stroke-width="1.5" d="M12 16s-4-4-4-7a4 4 0 1 1 8 0c0 3-4 7-4 7Z"/><circle cx="12" cy="9" r="1.6" fill="white"/>`),
  crop: svg(`<rect x="5" y="5" width="14" height="14" rx="3" fill="#d4c7ff"/><path d="M6 2v16h16M2 6h16v16M10 14l4-4" stroke="${O}" stroke-width="2"/>`),
  panels: svg(`<g stroke="${O}" stroke-width="1.6"><rect x="2" y="3" width="20" height="18" rx="3" fill="#fff"/><path d="M3 4h10L3 16Z" fill="#cabaff"/><path d="M21 20H6L21 4Z" fill="#ffcf73"/></g>`),
  movie: svg(`<path fill="#ffcf73" stroke="${O}" stroke-width="1.6" d="m15 10 6-3v12l-6-3Z"/><rect fill="#c8bafa" stroke="${O}" stroke-width="1.6" x="2" y="6" width="14" height="14" rx="4"/><circle fill="#fff" stroke="${O}" stroke-width="1.5" cx="9" cy="13" r="3.4"/><path d="M5 3h6" stroke="${O}" stroke-width="2"/>`),
  spot: svg(
    `<path d="M7 3.8h10a1 1 0 0 1 1 1v15.4l-6-4-6 4V4.8a1 1 0 0 1 1-1z" fill="#c9bff7" stroke="${O}" stroke-width="1.4"/>` +
      `<path d="M12 7.2l1.1 2.2 2.4.3-1.8 1.7.5 2.4-2.2-1.2-2.2 1.2.5-2.4-1.8-1.7 2.4-.3z" fill="#fff" stroke="#7466e8" stroke-width="1"/>`,
  ),
  addSpot: svg(
    `<path d="M6 3.8h9a1 1 0 0 1 1 1v15.4l-5.5-3.7L5 20.2V4.8a1 1 0 0 1 1-1z" fill="#c9bff7" stroke="${O}" stroke-width="1.4"/>` +
      `<circle cx="17.5" cy="16.5" r="4" fill="#fff" stroke="#3b9a5e" stroke-width="1.4"/>` +
      `<path d="M17.5 14.6v3.8M15.6 16.5h3.8" stroke="#3b9a5e" stroke-width="1.5"/>`,
  ),
  background: svg(
    `<rect x="3.5" y="4" width="17" height="16" rx="2.4" fill="#fdf6ea" stroke="${O}" stroke-width="1.4"/>` +
      `<path d="M3.8 9.4h16.4M3.8 14.6h16.4M9.3 4.2v15.6M14.7 4.2v15.6" stroke="#b9a68c" stroke-width="1"/>`,
  ),
  present: svg(
    `<rect x="3" y="4" width="18" height="12.5" rx="2" fill="#e4dafb" stroke="${O}" stroke-width="1.4"/>` +
      `<path d="M10.2 7.6v5.4l4.6-2.7z" fill="#7466e8" stroke="#7466e8" stroke-width="1.2"/>` +
      `<path d="M12 16.5v3.5M8.5 20h7" stroke="${O}" stroke-width="1.4"/>`,
  ),
  eye: svg(
    `<path d="M2.8 12s3.4-6 9.2-6 9.2 6 9.2 6-3.4 6-9.2 6-9.2-6-9.2-6z" fill="#fff" stroke="${O}" stroke-width="1.4"/>` +
      `<circle cx="12" cy="12" r="2.8" fill="#7466e8" stroke="${O}" stroke-width="1.2"/>`,
  ),
  eyeOff: svg(
    `<path d="M2.8 12s3.4-6 9.2-6 9.2 6 9.2 6-3.4 6-9.2 6-9.2-6-9.2-6z" fill="#f1eee9" stroke="#9a948b" stroke-width="1.4"/>` +
      `<path d="M4.5 19.5l15-15" stroke="${O}" stroke-width="1.6"/>`,
  ),
  lock: svg(
    `<rect x="5.5" y="10.5" width="13" height="9.5" rx="2" fill="#f5b83d" stroke="${O}" stroke-width="1.4"/>` +
      `<path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" stroke="${O}" stroke-width="1.5"/>` +
      `<circle cx="12" cy="15.2" r="1.3" fill="${O}"/>`,
  ),
  unlock: svg(
    `<rect x="5.5" y="10.5" width="13" height="9.5" rx="2" fill="#f1eee9" stroke="#9a948b" stroke-width="1.4"/>` +
      `<path d="M8.5 10.5V8a3.5 3.5 0 0 1 6.8-1.2" stroke="#9a948b" stroke-width="1.5"/>`,
  ),
  flip: svg(
    `<path d="M12 3v18" stroke="#7466e8" stroke-width="1.5" stroke-dasharray="2 2"/>` +
      `<path d="M9.5 6.5L3.5 17.5h6z" fill="#a9c9f3" stroke="${O}" stroke-width="1.4"/>` +
      `<path d="M14.5 6.5l6 11h-6z" fill="#fffdf8" stroke="${O}" stroke-width="1.4"/>`,
  ),
  flipX: svg(
    `<path d="M12 3v18" stroke="#7466e8" stroke-width="1.5" stroke-dasharray="2 2"/>` +
      `<path d="M9.5 6.5L3.5 17.5h6z" fill="#a9c9f3" stroke="${O}" stroke-width="1.4"/>` +
      `<path d="M14.5 6.5l6 11h-6z" fill="#fffdf8" stroke="${O}" stroke-width="1.4"/>`,
  ),
  flipY: svg(
    `<path d="M3 12h18" stroke="#7466e8" stroke-width="1.5" stroke-dasharray="2 2"/>` +
      `<path d="M6.5 9.5L17.5 3.5v6z" fill="#a9c9f3" stroke="${O}" stroke-width="1.4"/>` +
      `<path d="M6.5 14.5l11 6v-6z" fill="#fffdf8" stroke="${O}" stroke-width="1.4"/>`,
  ),
  link: svg(
    `<path d="M10.2 13.8a3.6 3.6 0 0 0 5.1 0l3.3-3.3a3.6 3.6 0 0 0-5.1-5.1l-1.2 1.2" stroke="#2e7bd6" stroke-width="1.8"/>` +
      `<path d="M13.8 10.2a3.6 3.6 0 0 0-5.1 0l-3.3 3.3a3.6 3.6 0 0 0 5.1 5.1l1.2-1.2" stroke="${O}" stroke-width="1.8"/>`,
  ),
  detach: svg(
    `<path d="m8 12-2 2a3 3 0 0 0 4 4l2-2m0-8 2-2a3 3 0 0 1 4 4l-2 2" stroke="${O}" stroke-width="1.8"/>` +
      `<path d="m5 5 3 3m8 8 3 3M3 9h2m14 6h2" stroke="#7466e8" stroke-width="1.9"/>`,
  ),
  openLink: svg(
    `<path d="M11 5H6.5A1.5 1.5 0 0 0 5 6.5v11A1.5 1.5 0 0 0 6.5 19h11a1.5 1.5 0 0 0 1.5-1.5V13" stroke="${O}" stroke-width="1.6"/>` +
      `<path d="M10.5 13.5L19 5M14 5h5v5" stroke="#7466e8" stroke-width="1.8"/>`,
  ),
  rotate: svg(
    `<path d="M18.5 12a6.5 6.5 0 1 1-2-4.7" stroke="${O}" stroke-width="1.7"/>` +
      `<path d="M17.4 3.6l-.6 4.2-4.1-.7" stroke="#7466e8" stroke-width="1.7"/>` +
      `<rect x="9.5" y="9.5" width="5" height="5" rx="1" fill="#a9c9f3" stroke="#2f6fc2" stroke-width="1.2" transform="rotate(20 12 12)"/>`,
  ),
  straighten: svg(
    `<path d="M4 17c2-1.5 3-4.5 5-4s1.6 3.5 4 3.2" stroke="#9a948b" stroke-width="1.4" stroke-dasharray="2 2"/>` +
      `<rect x="11" y="4.5" width="9" height="7" rx="1.5" fill="#a9c9f3" stroke="#2f6fc2" stroke-width="1.5"/>` +
      `<path d="M13.5 16.2l2.5 2.5 4-5" stroke="#3b9a5e" stroke-width="1.7"/>`,
  ),
  check: svg(`<path d="M6 12.5l4 4 8-9" stroke="#3b9a5e" stroke-width="2"/>`),
  /** Pick a color from the board. */
  eyedropper: svg(
    `<path d="M14.2 6.6l3.2 3.2-7.9 7.9c-.6.6-1.3.9-2.1 1l-1.8.2.2-1.8c.1-.8.4-1.5 1-2.1z" fill="#cfe5fb" stroke="${O}" stroke-width="1.4"/>` +
      `<path d="M7.4 14.8l5.4-5.4" stroke="#2e7bd6" stroke-width="2.2" stroke-opacity=".75"/>` +
      `<path d="M13 5.4l5.6 5.6M15.4 4.6a2 2 0 0 1 2.8 0l1.2 1.2a2 2 0 0 1 0 2.8l-1.4 1.4-4-4z" fill="#7466e8" stroke="${O}" stroke-width="1.4"/>`,
  ),
  /** Fill bucket: a tipped bucket with a drop of paint. */
  bucket: svg(
    `<path d="M10.2 4.2l8 8-6.4 6.4a1.8 1.8 0 0 1-2.6 0l-5.4-5.4a1.8 1.8 0 0 1 0-2.6z" fill="#fff" stroke="${O}" stroke-width="1.4"/>` +
      `<path d="M4 12.2h14.2l-6.4 6.4a1.8 1.8 0 0 1-2.6 0l-5.4-5.4c-.3-.3-.4-.6 .2-1z" fill="#7466e8"/>` +
      `<path d="M10.2 4.2l8 8-6.4 6.4a1.8 1.8 0 0 1-2.6 0l-5.4-5.4a1.8 1.8 0 0 1 0-2.6zM8.4 2.6l3.4 3.4" stroke="${O}" stroke-width="1.4"/>` +
      `<path d="M20 15.2c1 1.5 1.6 2.5 1.6 3.4a1.6 1.6 0 0 1-3.2 0c0-.9.6-1.9 1.6-3.4z" fill="#7466e8" stroke="${O}" stroke-width="1.1"/>`,
  ),
  /** Smudge: a fingertip pulling color along. */
  smudge: svg(
    `<path d="M3 18.6c3.2-2.6 6.4-3.4 10.4-3.2" stroke="#7466e8" stroke-width="4.4" stroke-opacity=".35"/>` +
      `<path d="M8.6 17c1.8-.8 3.6-1.2 5.6-1.2" stroke="#7466e8" stroke-width="4"/>` +
      `<path d="M12.2 14.6l4.6-9.4a2.1 2.1 0 0 1 3.8 1.8l-4.6 9.6c-.6 1.2-1.7 1.6-2.7 1.1s-1.6-1.9-1.1-3.1z" fill="#fff" stroke="${O}" stroke-width="1.4"/>` +
      `<path d="M13.2 14.8l1.2-2.4 2 1" stroke="${O}" stroke-width="1.1"/>`,
  ),
  /** Dashed lines. */
  dashed: svg(
    `<path d="M4.5 19.5l2.6-2.6M10.4 13.6l3.2-3.2M16.9 7.1l2.6-2.6" stroke="${O}" stroke-width="2.3"/>`,
  ),
  /** Opacity: a checkerboard fading into solid ink. */
  opacity: svg(
    `<rect x="4.5" y="4.5" width="15" height="15" rx="3.5" fill="#fff" stroke="${O}" stroke-width="1.3"/>` +
      `<path d="M8 4.5h3.5V8H8zM4.5 8H8v3.5H4.5zM8 11.5h3.5V15H8zM4.5 15H8v3.5a1 1 0 0 1-.4 0H6.5a2 2 0 0 1-2-2zM11.5 8H15v3.5h-3.5zM11.5 15H15v3.5h-3.5z" fill="#d8d2c8"/>` +
      `<path d="M15 4.5h1a3.5 3.5 0 0 1 3.5 3.5v8a3.5 3.5 0 0 1-3.5 3.5h-1z" fill="#7466e8"/>` +
      `<rect x="4.5" y="4.5" width="15" height="15" rx="3.5" stroke="${O}" stroke-width="1.3"/>`,
  ),
  /** + Add (phones): a plus on a soft purple tile, like Canva's. */
  add: svg(
    `<rect x="3.5" y="3.5" width="17" height="17" rx="5" fill="#e6defc" stroke="${O}" stroke-width="1.3"/>` +
      `<path d="M12 8v8M8 12h8" stroke="#5b4bd0" stroke-width="2"/>`,
  ),
  /** More: three dots. */
  more: svg(
    `<circle cx="6" cy="12" r="1.8" fill="${O}"/><circle cx="12" cy="12" r="1.8" fill="${O}"/><circle cx="18" cy="12" r="1.8" fill="${O}"/>`,
  ),
  /** The toolbar itself: a bar of little buttons. */
  toolbar: svg(
    `<rect x="3" y="7.5" width="18" height="9" rx="3" fill="#fffdf8" stroke="${O}" stroke-width="1.4"/>` +
      `<circle cx="7.5" cy="12" r="1.6" fill="#f5b83d"/><circle cx="12" cy="12" r="1.6" fill="#7466e8"/><circle cx="16.5" cy="12" r="1.6" fill="#3b9a5e"/>`,
  ),
  /** Hide the tools: corners of a clear frame. */
  focus: svg(
    `<path d="M4.5 9V6a1.5 1.5 0 0 1 1.5-1.5h3M15 4.5h3A1.5 1.5 0 0 1 19.5 6v3M19.5 15v3a1.5 1.5 0 0 1-1.5 1.5h-3M9 19.5H6A1.5 1.5 0 0 1 4.5 18v-3" stroke="${O}" stroke-width="1.6"/>` +
      `<circle cx="12" cy="12" r="2.6" fill="#e6defc" stroke="#7466e8" stroke-width="1.4"/>`,
  ),
  /** Boards in tabs: two boards, one behind the other. */
  boards: svg(
    `<rect x="7" y="3.5" width="13.5" height="11" rx="2.2" fill="#e6defc" stroke="${O}" stroke-width="1.3"/>` +
      `<rect x="3.5" y="8" width="13.5" height="12" rx="2.2" fill="#fffdf8" stroke="${O}" stroke-width="1.4"/>` +
      `<path d="M6.5 15.5c1.2-2 2.2-2.8 3-2.6.9.3-.3 2.4.5 2.6.8.2 1.6-1.8 2.5-1.6" stroke="#7466e8" stroke-width="1.3"/>`,
  ),
  /** New board: a sheet with a plus. */
  newBoard: svg(
    `<rect x="4" y="4.5" width="16" height="15" rx="3" fill="#fffdf8" stroke="${O}" stroke-width="1.4"/>` +
      `<path d="M12 8.5v7M8.5 12h7" stroke="#5b4bd0" stroke-width="1.9"/>`,
  ),
  /** Templates: a board with ready-made boxes on it. */
  template: svg(
    `<rect x="3.5" y="4" width="17" height="16" rx="3" fill="#fffdf8" stroke="${O}" stroke-width="1.4"/>` +
      `<rect x="6" y="7" width="5" height="10" rx="1" fill="#ffd8c4" stroke="${O}" stroke-width="1"/>` +
      `<rect x="13" y="7" width="5" height="4" rx="1" fill="#cfe5fb" stroke="${O}" stroke-width="1"/>` +
      `<rect x="13" y="13" width="5" height="4" rx="1" fill="#cdeedb" stroke="${O}" stroke-width="1"/>`,
  ),
  /** A handwritten "a" on its line. */
  handwriting: svg(
    `<path d="M3.5 18.5h17" stroke="#a99fe0" stroke-width="1.6"/>` +
      `<path d="M14.5 7.2c-3.4-2-7.6.8-7.6 4.9 0 3.4 3.5 4.3 5.6 1.7 1.3-1.6 2.1-4 2.5-6.4-.6 3.2-.9 7.4 1.4 7.8 1.2.2 2.4-.7 3.2-2.1" fill="none" stroke="${O}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`,
  ),
  shuffle: svg(
    `<path d="M4 7.5h3.2c4.6 0 5 9 9.6 9H20M4 16.5h3.2c1.9 0 3.1-1.5 4.1-3.3M13 9.8c.9-1.3 2-2.3 3.8-2.3H20" fill="none" stroke="${O}" stroke-width="1.7" stroke-linecap="round"/>` +
      `<path d="M17.8 5l2.7 2.5-2.7 2.5M17.8 14l2.7 2.5-2.7 2.5" fill="none" stroke="${O}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>`,
  ),
} as const;

export type IconName = keyof typeof ICONS;

/** Small app mark used in the status bar and About box. */
const mascot = new URL("../../scripts/app-icon.svg", import.meta.url).href;
export const LOGO = `<img src="${mascot}" width="24" height="24" alt="" style="vertical-align:middle"/>`;
