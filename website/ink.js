// Each drawing starts with a few continuous pen strokes in its own viewBox.
// The broad nib then uncovers the actual colored SVG, including its moving parts.
(() => {
  if (!("IntersectionObserver" in window) || !window.SVGMaskElement) return;

  // Draw the glass in order, lifting the nib between carriages.
  const windows = [0,114,228].map(x =>
    [8,25,42,63,79,96].map(dx => `M${x+dx} 13l10-1v10l-10 1Z`).join("")
  );
  const train = [
    "M-31 34Q-19 6-12 7L52 6 111 7 177 6 234 7 351 7Q362 5 373 35L317 37Q161 35-27 37",
    ...windows
  ];
  const drawings = [
    {
      at:".ridge", ms:1660, pen:1.15, width:3, sweep:.29,
      lines:[
        "M-8 48Q9 35 24 52C37 34 64 44 64 61Q85 46 98 68C136 64 117 111 104 108Q121 123 112 140C160 120 187 163 145 174L163 163Q219 176 283 160L270 182 244 184 248 238",
        "M231 230Q311 251 367 243L498 264Q702 262 896 264L1030 243Q1144 228 1223 225L1320 209",
        "M946 219Q1118 171 1229 68L1243 70 1254 67 1272 70 1286 67Q1371 145 1447 172",
        "M1364 129 1318 114 1331 130 1292 108 1298 128 1274 102 1272 115 1261 97 1236 133 1241 104 1216 126 1220 110 1163 148"
      ]
    },
    {
      at:".railway > g", box:[-40,-19,480,71], ms:1220, delay:1370,
      pen:.86, width:2.6, sweep:.56, lines:train
    },
    {
      at:".plane", ms:1120, pen:0, lines:[
        "M51 114 230 75 173 186 129 140 104 160 102 132Z",
        "M87 67Q86 42 89 24L116 38Q135 27 155 33L180 11 196 49Q212 78 180 93L100 124"
      ]
    },
    {
      at:".stars", ms:1240, pen:0, lines:[
        ...(page.dataset.theme === "night" ? [
          "M80 73C82 43 101 17 135 17 194 11 213 115 144 125",
          "M103 67q6 10 14 0m28-2q7 9 14-1m-35 12q6 6 11-1"
        ] : [
          "M78 78C79 53 99 31 130 31 183 26 207 113 146 126",
          "M99 80q5-10 12-2M137 75q6-10 12-3M117 82q6 9 12-1"
        ]),
        "M10 128q-2-15 21-17c-6-27 23-38 39-20 14-30 54-6 49 15 23-9 42 10 30 23Q83 127 10 128"
      ]
    },
    {
      at:".pointer-cat svg", pen:.93, lines:[
        "M30 50 34 10 62 25Q80 17 98 22L117 1 133 39C164 87 100 102 60 96Q10 88 30 50",
        "M55 58c-1-8 8-8 8-1s-8 8-8 1M100 54c-1-8 8-8 8-1s-8 8-8 1",
        "M74 72q3 5 8-1 4 6 8-1M33 65 11 61M33 72 14 79M131 53l20-5M132 61l19 6",
        "M47 93 39 122 25 132 5 145 27 152 146 138Q159 127 143 118L27 132",
        "M125 123Q148 142 154 95C160 72 181 91 168 118Q157 146 120 145"
      ]
    },
    {
      at:".stack svg:first-child", ms:820, pen:0, lines:[
        "M257 74C254 19 325 13 338 58Q350 115 289 109 261 104 257 74",
        "M12 78Q15 67 29 67 33 48 54 60 68 42 85 64 133 64 151 78L12 78"
      ]
    },
    {
      at:".stack svg:nth-child(2)", ms:970, pen:0, delay:140, lines:[
        "M-2 162Q68 136 148 49L163 50 172 47 199 48Q293 121 405 147",
        "M260 93 230 84 241 99 208 81 211 96 190 76 179 72 155 103 159 78 129 96"
      ]
    },
    {
      at:".stack svg:last-child", ms:900, delay:410, pen:.6, lines:[
        "M38 182Q46 161 58 161L197 162 341 161Q352 161 362 184L40 185",
        "M70 166h9v8h-9ZM84 166h9v8h-9ZM98 166h9v8h-9ZM114 166h9v8h-9ZM128 166h9v8h-9ZM141 166h9v8h-9Z",
        "M1 193Q217 196 398 191"
      ]
    },
    {
      at:".sketch", pen:.9, lines:[
        "M31 23Q79 17 114 8L131 77 46 92 31 23 25 31 44 101 138 83",
        "M107 77 114 56 160 6Q171 1 175 15L130 65 107 77 114 56 130 65",
        "M56 75q12-31 11-11c-1 21 19-10 18-3-4 21 16-10 19 1"
      ]
    },
    {
      at:".peeker", pen:.77, lines:[
        "M4 77Q39 76 62 77Q48 59 61 38L67 5 89 19Q105 14 121 19L139 4 147 37Q161 59 144 76L202 77",
        "M82 47c0-6 7-6 7 0s-7 7-7 0M120 48c0-6 7-6 7 0s-7 7-7 0",
        "M98 60q3 5 6 0 5 5 7-1M61 49l-16-4M61 56l-16 5M147 49l15-4M146 57l16 5",
        "M147 77C150 58 119 60 121 77Q123 94 139 86L146 77",
        "M85 77C87 61 61 59 61 77Q62 92 79 87L85 77"
      ]
    },
    {
      at:".retreat svg", pen:1.04, lines:[
        "M20 89 23 51 51 66Q70 58 88 62L108 44 119 80Q139 105 116 126L99 133Q82 137 38 132 2 118 20 89",
        "M39 99q10 10 20-2M83 96q10 9 19-2",
        "M64 112q3 5 8-1 4 6 8-1M21 104 1 99M20 111 4 118M120 95l19-6M121 102l20 5",
        "M114 66Q158 35 200 63C226 82 238 127 202 141Q177 151 116 142C94 139 103 114 122 119Q192 136 204 107",
        "M57 30h11L57 41h12M78 17h16L78 33h17M109 6h19l-19 19h20"
      ]
    },
    {
      at:".interlude", span:.29, pen:.92, width:3, color:"#9584ca", lines:[
        "M4 24Q114 30 227 25C305 21 381 19 452 24Q466 21 469 3Q470 22 487 23 475 25 470 43 468 26 452 24L520 23Q597 19 704 23 830 29 936 23"
      ]
    },
    {
      at:".bye", pen:.93, lines:[
        "M29 49 32 9 60 24Q81 16 96 20L115 1 127 40Q142 71 113 85L97 91Q2 109 29 49",
        "M47 62q7-10 17-3M98 53c-1-7 8-8 8 0s-8 7-8 0",
        "M73 71q4 6 8-1 4 6 8-1M32 63l-20-3M32 70l-19 7M129 52l18-7M130 60l20 5",
        "M43 91Q27 142 60 144L97 145Q142 151 131 112L138 95Q134 68 116 84L97 110",
        "M128 120Q156 130 154 94Q164 73 172 96C178 141 143 153 115 142"
      ]
    },
    {
      at:"#support h2 svg", start:.14, pen:.91, width:5, color:"#dc4c78",
      lines:["M53 80C-18 37 1-9 45 31 68-22 131 16 53 80Z"]
    },
    {
      at:".foothills", pen:1.1, width:3, sweep:.28, lines:[
        "M0 54Q56 28 76 82 100 61 144 115L158 120C151 21 267 12 244 128L313 132 327 120 364 119 385 140",
        "M0 128C95 110 223 121 349 147 446 172 616 156 708 169 877 163 1002 177 1143 144L1161 139 1150 123 1161 86 1175 132 1200 64 1215 130Q1283 112 1318 115L1334 57 1354 111 1380 20 1405 115 1440 115"
      ]
    }
  ];

  const clamp = t => Math.max(0, Math.min(1, t));
  function element(parent, tag, attrs = {}) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key,value] of Object.entries(attrs)) node.setAttribute(key, value);
    parent.append(node);
    return node;
  }

  // Overlapping, slightly slanted passes with a broad nib. Draw past the edges
  // so the last frame and the original artwork are identical.
  function brush(box) {
    const [x,y,w,h] = box;
    const step = Math.min(w / 12, h * .6);
    const tilt = Math.min(h * .24, w * .15);
    let d = `M${x-tilt-step} ${y+h+3}`;
    for (let i = x-tilt-step; i <= x+w+step; i += step) {
      d += `L${i+tilt} ${y-3}L${i+step} ${y+h+3}`;
    }
    return {d, "stroke-width":step*2.4, "stroke-linejoin":"round", stroke:"white", fill:"none",
      pathLength:1, "stroke-dasharray":1, "stroke-dashoffset":1};
  }

  let serial = 0;
  function sketch(target, {lines, box, pen, width = 3.1, color = "#363048", sweep = .62}) {
    if (!box) {
      const {x,y,width,height} = target.viewBox.baseVal;
      box = [x,y,width,height];
    }
    const [x,y,w,h] = box;
    const id = "brush-" + ++serial;
    const mask = element(target, "mask", {id, maskUnits:"userSpaceOnUse", x, y, width:w, height:h});
    const paint = element(mask, "path", brush(box));
    const art = element(target, "g", {mask:`url(#${id})`});
    for (const child of [...target.children]) {
      if (child !== mask && child !== art && child.localName !== "defs") art.append(child);
    }
    const draft = element(target, "g", {class:"ink-draft", stroke:color, "stroke-width":width, fill:"none"});
    let length = 0;
    const strokes = lines.map(d => {
      const path = element(draft, "path", {d, pathLength:1, "stroke-dasharray":1, opacity:0});
      // Sample a detached path so measuring the tip cannot force page layout.
      const guide = path.cloneNode(false);
      const size = guide.getTotalLength();
      const start = length;
      length += size;
      return {path, guide, start, size};
    });
    // Real color covers the pencil guide. Keep only the marker above the paint.
    target.insertBefore(draft, art);
    const marker = pen ? element(target, "use", {href:"#board-marker", class:"ink-nib", opacity:0}) : null;
    target.classList.add("inking");
    target.classList.remove("ink-wait");

    let erasing = false;
    function draw(t, reverse = false) {
      // Reuse the same guides after either endpoint, without rewrapping the art.
      if (!mask.parentNode) {
        art.before(mask, draft);
        art.setAttribute("mask",`url(#${id})`);
        if (marker) target.append(marker);
        target.classList.add("inking");
      }
      if (marker && erasing !== reverse) {
        erasing = reverse;
        marker.setAttribute("href",reverse ? "#board-eraser" : "#board-marker");
      }
      const distance = clamp(t/.82) * length;
      let tip;
      for (const stroke of strokes) {
        const {path,start,size} = stroke;
        const progress = clamp((distance-start)/size);
        if (progress !== stroke.progress) {
          path.setAttribute("opacity",progress > 0 ? 1 : 0);
          path.setAttribute("stroke-dashoffset",1-progress);
          stroke.progress = progress;
        }
        if (marker && progress > 0 && progress < 1) {
          tip = stroke.guide.getPointAtLength(progress * size);
          // Lift at each break in the outline instead of dragging ink across it.
          const edge = Math.min(distance-start,start+size-distance);
          marker.setAttribute("opacity",clamp(edge/(length*.04)));
        }
      }
      // Rub away the last wash of color before retracing the individual lines.
      if (marker && reverse && t >= .82) {
        const u = clamp((t-sweep)/(.97-sweep));
        tip = {x:x+w*u, y:y+h*(.53+.12*Math.sin(u*16))};
        marker.setAttribute("opacity",clamp(Math.min(.97-t,t-.82)/.025));
      }
      if (tip) {
        const angle = 5*Math.sin(11*t)-4*Math.sin(5*t);
        marker.setAttribute("transform",`translate(${tip.x} ${tip.y}) rotate(${angle}) scale(${pen})`);
      } else if (marker) marker.setAttribute("opacity",0);
      paint.setAttribute("stroke-dashoffset",1-clamp((t-sweep)/(.97-sweep)));
      draft.setAttribute("opacity",1-clamp((t-.74)/.23));
    }
    function finish() {
      // Leave the artwork in place so the train, waving paw and eyes keep their clocks.
      art.removeAttribute("mask");
      marker?.remove();
      draft.remove();
      mask.remove();
      target.classList.remove("inking");
    }
    return {draw, finish};
  }

  const enabled = () => page.dataset.motion === "on";

  // Only the opening scene and the user-selected Layers demo need a clock.
  // Visitors can see them without scrolling. Scrolling ahead finishes the intro.
  const timed = new Map();
  let clock = 0;
  function tick(now) {
    clock = 0;
    for (const [target,job] of timed) {
      if (job.last) job.elapsed += now-job.last;
      job.last = now;
      if (job.intro) job.elapsed = Math.max(job.elapsed,scrollY*11-job.delay);
      if (job.elapsed >= job.ms) {
        job.finish();
        timed.delete(target);
        observer.unobserve(target);
      } else if (job.elapsed >= 0) job.draw(job.elapsed / job.ms);
    }
    if (timed.size && enabled()) clock = requestAnimationFrame(tick);
  }
  const observer = new IntersectionObserver(entries => {
    for (const {target,isIntersecting} of entries) {
      const job = timed.get(target);
      if (job && !isIntersecting) {
        job.finish();
        timed.delete(target);
        observer.unobserve(target);
      } else if (!job && isIntersecting) {
        const plan = plans.get(target);
        if (!enabled()) {
          target.classList.remove("ink-wait");
          observer.unobserve(target);
          continue;
        }
        const delay = plan.delay || 0;
        timed.set(target,{...sketch(target,plan), intro:!!target.closest(".opening"),
          ms:plan.ms, delay, elapsed:-delay});
      }
    }
    if (timed.size && !clock && enabled()) clock = requestAnimationFrame(tick);
  });

  // A section drawing uses distance, never elapsed time. Read geometry together
  // before changing any SVG. Cap the range so the last hill finishes at the footer.
  const plans = new Map();
  const scrollArt = new Map();
  let frame = 0;
  function paintScroll() {
    frame = 0;
    if (!enabled()) return;
    const height = innerHeight;
    const bottom = page.scrollHeight - scrollY;
    const positions = [];
    for (const [el,plan] of scrollArt) {
      const top = el.getBoundingClientRect().top;
      const start = height * (1 - (plan.start || 0));
      const available = bottom - top - (height - start) - 12;
      const span = Math.max(1,Math.min(height * (plan.span || .42),420,available));
      positions.push([el,plan,clamp((start-top)/span)]);
    }
    for (const [el,plan,t] of positions) {
      if (t === plan.progress) continue;
      const reverse = t < plan.progress;
      plan.progress = t;
      if (!plan.lines) {
        el.style.setProperty("--paint",t);
        continue;
      }
      el.classList.toggle("ink-wait",t === 0);
      if (t === 0 || t === 1) {
        plan.job?.finish();
      } else {
        plan.job ??= sketch(el,plan);
        plan.job.draw(t,reverse);
      }
    }
  }
  function queuePaint() {
    if (!frame && enabled() && scrollArt.size) frame = requestAnimationFrame(paintScroll);
  }

  function sync() {
    cancelAnimationFrame(clock);
    clock = 0;
    if (!page.dataset.motion) {
      for (const [target,job] of timed) {
        job.finish();
        observer.unobserve(target);
      }
      timed.clear();
      // Reduced motion always shows the finished artwork. A manual pause instead
      // holds the current stroke, and resume samples the new scroll position.
      for (const plan of scrollArt.values()) {
        plan.job?.finish();
        plan.progress = undefined;
      }
    }
    for (const job of timed.values()) job.last = 0;
    if (enabled() && timed.size) clock = requestAnimationFrame(tick);
    queuePaint();
  }
  for (const plan of drawings) {
    const target = $(plan.at);
    if (!target) continue;
    target.classList.add("ink-wait");
    if (plan.ms) {
      plans.set(target,plan);
      observer.observe(target);
    } else scrollArt.set(target,plan);
  }
  for (const el of all("#discover h2, #features h2, #gallery h2, #templates h2, #download h2, #faq h2, .seam")) {
    el.classList.add("ink-swipe");
    scrollArt.set(el,{span:el.matches(".seam") ? .26 : .19, start:.05});
  }
  addEventListener("scroll",queuePaint,{passive:true});
  addEventListener("resize",queuePaint);
  if ("ResizeObserver" in window) new ResizeObserver(queuePaint).observe(document.body);
  new MutationObserver(sync).observe(page,{attributes:true,attributeFilter:["data-motion"]});
  paintScroll();
})();
