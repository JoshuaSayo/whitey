// Everything here is a local illustration. App recordings remain in the tools section.
(() => {
  const active = () => document.documentElement.dataset.motion === "on";
  const drawing = $("#playground");
  if (!$(".tools", drawing).hidden) {
    const preferred = $(".hero [data-preferred]") || $(".hero [data-exe]");
    for (const link of all(".hero [data-exe], .hero [data-apk]")) link.hidden = link !== preferred;
    $(".try").hidden = false;
    $(".try").onclick = event => {
      if (event.ctrlKey || event.shiftKey || event.altKey || event.metaKey) return;
      event.preventDefault();
      if (location.protocol !== "file:" && location.hash !== "#playground") history.pushState(null,"","#playground");
      drawing.scrollIntoView({block:"start"});
      $(".tools button[aria-pressed=true]", drawing)?.focus({preventScroll:true});
    };
  }
  // Use the same composition for the zoom demo, saved views and guided tour.
  for (const frame of all(".zoom, .spots, .film")) {
    frame.prepend($("#atlas").content.cloneNode(true));
  }
  const browse = all(".experiments button");
  const picker = $(".demo-picker select");
  const demos = browse.map(button => document.getElementById(button.getAttribute("aria-controls")));
  $("#discover").hidden = false;
  $(".demo-nav").hidden = false;
  function showDemo(i) {
    browse.forEach((el, n) => el.setAttribute("aria-pressed", String(i === n)));
    demos.forEach((el, n) => el.hidden = i !== n);
    picker.selectedIndex = i;
  }
  browse.forEach((button, i) => {
    picker.add(new Option(button.textContent, demos[i].id));
    button.onclick = () => showDemo(i);
  });
  picker.onchange = () => showDemo(picker.selectedIndex);
  function openConnected() {
    const demo = $("#connected");
    showDemo(demos.indexOf(demo));
    demo.scrollIntoView({block:"start"});
    demo.querySelector("input").focus({preventScroll:true});
  }
  for (const link of all('a[href="#connected"]')) {
    link.hidden = false;
    link.onclick = event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (location.hash !== "#connected") history.pushState(null, "", "#connected");
      openConnected();
    };
  }
  window.addEventListener("hashchange", () => { if (location.hash === "#connected") openConnected(); });
  if (location.hash === "#connected") requestAnimationFrame(openConnected);
  function openFlow() {
    showDemo(0);
    const target = demos[0];
    target.scrollIntoView({ block: "start" });
    target.querySelector("button").focus({ preventScroll: true });
  }
  for (const link of all(".flow-jump")) {
    link.hidden = false;
    link.onclick = event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      if (location.hash !== "#flowchart") history.pushState(null, "", "#flowchart");
      openFlow();
    };
  }
  window.addEventListener("hashchange", () => { if (location.hash === "#flowchart") openFlow(); });
  if (location.hash === "#flowchart") requestAnimationFrame(openFlow);
  // Work in the SVG's coordinate system so dragging stays accurate at any zoom.
  const story = $("#demo-connectors");
  const paper = $(".story-notes", story);
  const nodes = all(".story-note", paper);
  const lines = all(".map-ink > g", paper);
  const controls = all(".demo-actions button", story);
  const original = [[164,223],[613,111],[618,336]];
  let centers, mode;
  function redraw() {
    nodes.forEach((node, i) => {
      node.style.left = centers[i][0] / 8 + "%";
      node.style.top = centers[i][1] / 4.5 + "%";
    });
    lines.forEach((group,i) => {
      const [x,y] = centers[0], [u,v] = centers[i+1];
      const dx = u-x, dy = v-y;
      const side = Math.abs(dx) >= Math.abs(dy);
      const t = 1 / Math.max(Math.abs(dx)/104,Math.abs(dy)/84,1);
      const ox = mode !== 2 ? dx*t : side ? Math.sign(dx)*104 : 0;
      const oy = mode !== 2 ? dy*t : side ? 0 : Math.sign(dy)*84;
      const a = x+ox, b = y+oy, c = u-ox, d = v-oy;
      const mx = (x+u)/2, my = (y+v)/2;
      const bend = (i ? 1 : -1) * Math.min(86,Math.hypot(c-a,d-b)*.34);
      const bx = side ? 0 : bend, by = side ? bend : 0;
      const middle = ["", " Q"+(mx+bx)+" "+(my+by),
        side ? " H"+mx+" V"+d : " V"+my+" H"+c][mode];
      $("path",group).setAttribute("d","M"+a+" "+b+middle+(mode === 1 ? " " : " L")+c+" "+d);
      $("g",group).setAttribute("transform","translate("+(mx+(mode===1 ? bx/2 : 0))+" "+(my+(mode===1 ? by/2 : 0))+")");
    });
  }
  function route(index) {
    if (index === 3) {
      centers = original.map(p => p.slice());
      index = 1;
    }
    mode = index;
    controls.slice(0,3).forEach((el,i) => el.setAttribute("aria-pressed",String(mode===i)));
    redraw();
  }
  controls.forEach((el,i) => el.onclick = () => route(i));
  nodes.forEach((node,i) => {
    const move = (x,y) => {
      const cx = Math.max(115,Math.min(685,x)), cy = Math.max(96,Math.min(354,y));
      // Leave enough room for a tip, even if two notes are dragged together.
      if (centers.some(([u,v],j) => j!==i && Math.abs(u-cx)<236 && Math.abs(v-cy)<191)) return;
      centers[i] = [cx,cy];
      redraw();
    };
    node.onpointerdown = event => {
      if (!event.isPrimary || event.button!==0) return;
      const [x,y] = centers[i];
      const unit = 800/paper.clientWidth;
      node.setPointerCapture(event.pointerId);
      node.onpointermove = e => {
        if (e.pointerId === event.pointerId) move(x+(e.clientX-event.clientX)*unit,y+(e.clientY-event.clientY)*unit);
      };
    };
    node.onlostpointercapture = () => node.onpointermove = null;
    node.onkeydown = e => {
      const dir = { ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1] }[e.key];
      if (!dir) return;
      e.preventDefault();
      move(centers[i][0]+dir[0]*16,centers[i][1]+dir[1]*16);
    };
  });
  route(3);
  // Only the picture fades. Both layers turn around the same axis.
  const desk = $("#demo-references");
  const fade = $("#fade",desk);
  fade.oninput = () => {
    $(".photo img",desk).style.opacity = fade.valueAsNumber / 100;
    $("output",desk).value = fade.value+"%";
    fade.setAttribute("aria-valuetext",fade.value+"% opacity");
  };
  fade.oninput();
  for (const flip of all("[data-flip]",desk)) {
    flip.onclick = () => {
      const on = $(".photo",desk).classList.toggle("flip-"+flip.dataset.flip);
      flip.setAttribute("aria-pressed",String(on));
    };
  }
  // Cycle local examples without reading the clipboard or contacting a provider.
  const links = [
    ["mood","From dusk to dawn"],
    ["comic","The last delivery"],
    ["travel","Postcards from Fuji"],
    ["character","Sora, sky courier"]
  ];
  const linkCard = $(".link-card",desk);
  let linkIndex = 0;
  $(".paste-link",desk).onclick = () => {
    linkIndex = (linkIndex+1) % links.length;
    const [board,title] = links[linkIndex];
    const example = $('.picker [data-board="'+board+'"]');
    const type = example.textContent.trim();
    linkCard.href = example.href;
    $("img",linkCard).src = example.href;
    $("small",linkCard).textContent = "Whitey · "+type;
    $("span",linkCard).textContent = title;
    linkCard.dataset.title = title+" · "+type;
    if (active()) linkCard.animate([
      {transform:"translateY(-12%) rotate(5deg)",opacity:.3},
      {transform:"translateY(2%) rotate(-1deg)",offset:.74},
      {transform:"none",opacity:1}
    ],{duration:360,easing:"ease-out"});
  };

  function experiment(key) {
    const scene = $("#demo-" + key);
    return {scene, frame:$(".frame",scene), buttons:all("button",scene), status:$("output",scene)};
  }
  function toggle(key, title, start, end) {
    const {frame,buttons:[button],status} = experiment(key);
    const original = button.textContent;
    status.value = start;
    button.onclick = () => {
      const changed = frame.classList.toggle("changed");
      button.textContent = changed ? title : original;
      status.value = changed ? end : start;
    };
  }
  toggle("zoom","Zoom in","Photo detail","Whole route");
  toggle("straight","Sketch again","Freehand","Rectangle");
  toggle("layers","Stack layers","Together","Separated");
  const layers = experiment("layers");
  all("input",layers.scene).forEach((box,i)=>{
    box.onchange = () => {
      all(".stack svg",layers.frame)[i].style.visibility = box.checked ? "visible" : "hidden";
    };
  });
  const find = experiment("find");
  const search = $("input",find.scene);
  search.oninput = () => {
    const term = search.value.toLowerCase().trim();
    const notes = all(".scribbles span",find.frame);
    const matches = notes.filter(note=>term && note.textContent.toLowerCase().includes(term));
    notes.forEach(note=>{
      note.classList.toggle("hit",matches.includes(note));
      note.classList.toggle("dim",!!matches.length && !matches.includes(note));
    });
    const offset = [28,0,-28][notes.indexOf(matches[0])];
    $(".scribbles",find.frame).style.transform = matches.length===1 ? "translateX("+offset+"%) scale(1.25)" : "";
    find.status.value = !term ? "3 notes" : !matches.length ? "No match. Try train." :
      matches.length === 1 ? matches[0].textContent : matches.length+" matches";
  };
  search.oninput();

  const spots = experiment("spots");
  // Coordinates are percentages of the map. Scale about the center of the viewport.
  const places = [[17,20,"Tokyo"],[83,20,"Mt. Fuji"],[83,80,"Kyoto"],[17,80,"Osaka"]];
  function view(scale,x=50,y=50) {
    return "scale("+scale+") translate("+(50-x)+"%, "+(50-y)+"%)";
  }
  function stop(n) {
    const [x,y,name] = places[n];
    $(".map",spots.frame).style.transform = view(2.4,x,y);
    spots.status.value = (n+1)+" / "+places.length+" · "+name;
    spots.buttons[0].disabled = n === 0;
    spots.buttons[1].textContent = n===places.length-1 ? "Start again" : "Next stop";
    spots.buttons[0].onclick = ()=>stop(Math.max(0,n-1));
    spots.buttons[1].onclick = ()=>stop((n+1)%places.length);
  }
  stop(0);

  const pin = experiment("pin");
  const [pinIt,openTimes] = pin.buttons;
  function updatePin() {
    const pinned = pin.frame.classList.contains("pinned");
    const front = pin.frame.classList.contains("front");
    pinIt.textContent = pinned ? "Unpin Whitey" : "Pin Whitey";
    openTimes.textContent = front ? "Return to note" : "Open timetable";
    pin.status.value = pinned ? "Whitey stays on top" : front ? "Timetable in front" : "Note in front";
  }
  pinIt.onclick = () => { pin.frame.classList.toggle("pinned"); updatePin(); };
  openTimes.onclick = () => { pin.frame.classList.toggle("front"); updatePin(); };
  updatePin();
  const recovery = experiment("restore");
  const [compare,restore] = recovery.buttons;
  let previewing = false;
  let restored = false;
  function updateBackup() {
    recovery.frame.classList.toggle("complete",previewing || restored);
    compare.textContent = previewing ? "View latest" : "Preview backup";
    compare.disabled = restored;
    restore.textContent = restored ? "Undo restore" : "Restore";
    restore.disabled = !restored && !previewing;
    recovery.status.value = restored ? "Restored" : previewing ? "Backup · 9:30" : "Latest · 9:42";
  }
  compare.onclick = () => { previewing = !previewing; updateBackup(); };
  restore.onclick = () => { restored = !restored; previewing = false; updateBackup(); };
  updateBackup();

  const prompts = {
    webtoon: ["Three panels", "A train pulls in. The doors open. A cat in a conductor’s cap checks your ticket.", "Show the same platform in spring, in winter and a hundred years from now.", "A paper plane lands on the sill. Show who sent it without using a single word."],
    story: ["A story in three acts", "A letter arrives a year early. Who opens it, what changes, and what happens on the day it was due?", "Each night a different station vanishes. Who notices first? What happens when only one is left?", "A baker trades in memories. Plan the first sale, the one they regret and the one that puts it right."],
    fic: ["A scene to write", "Two rivals miss the last train. Write the moment one offers to share an umbrella.", "Retell the big reunion through the eyes of the only person who wanted it to go wrong.", "Give two characters a day off. Which one tries to turn it into an adventure?"],
    character: ["A character to draw", "Sketch the keeper of a lantern shop. How does their face change when a flame starts to talk?", "Give a shy courier a new uniform. Draw six reactions to the first parcel of the day.", "Design a mountain guide who’s afraid of heights. What do they carry for courage?"],
    mood: ["A palette to collect", "Build a rainy station at dusk from three colors, two textures and one warm light.", "Collect the colors of a bakery just before sunrise. What would the air smell like?", "Show the same garden in summer and winter. Keep one color in both."]
  };
  const projects = $(".projects");
  const prompt = $(".prompt");
  const showIdea = () => {
    const key = $("[aria-pressed=true]",projects).dataset.project;
    const [heading,...ideas] = prompts[key];
    const line = $("p",prompt);
    $("h3",prompt).textContent = heading;
    line.textContent = ideas[(ideas.indexOf(line.textContent)+1) % ideas.length];
  };
  $("button",prompt).onclick = showIdea;
  const filters = all("button",projects);
  for (const filter of filters) {
    filter.onclick = () => {
      if (filter.getAttribute("aria-pressed") === "true") return;
      const key = filter.dataset.project;
      for (const item of filters) item.setAttribute("aria-pressed",String(item === filter));
      for (const template of all(".template")) {
        template.hidden = key !== "all" && template.dataset.project !== key;
      }
      prompt.hidden = key === "all";
      if (!prompt.hidden) showIdea();
    };
  }
  projects.hidden = false;
  $(".prompt-tip").hidden = false;

  const choices = all(".picker a");
  const versions = all(".switch button");
  const imageLink = $(".album-view");
  const download = $(".album-note a");
  let selection = choices[0];
  let finished = true;
  function choose(board, complete) {
    selection = board;
    finished = complete;
    for (const choice of choices) {
      if (choice === board) choice.setAttribute("aria-current","true");
      else choice.removeAttribute("aria-current");
    }
    versions.forEach((button,i)=>button.setAttribute("aria-pressed",String(i === Number(complete))));
    const file = board.href.replace(/\.webp$/,complete ? "" : "-start");
    const version = complete ? "finished" : "starter";
    const label = board.textContent.trim()+" · "+version+" example";
    imageLink.href = file+".webp";
    imageLink.dataset.title = label;
    imageLink.setAttribute("aria-label","Enlarge "+label);
    const image = $("img",imageLink);
    image.alt = label;
    image.src = imageLink.href;
    download.href = file+".whitey";
    $("span",download).textContent = "Get "+version+" .whitey";
    $(".album-note p").textContent = complete ? board.dataset.story : "Start your own "+board.textContent.trim().toLowerCase()+" with this editable layout.";
  }
  choices.forEach(a=>a.onclick = event=>{
    if (event.ctrlKey || event.shiftKey || event.altKey || event.metaKey) return;
    event.preventDefault();
    choose(a,finished);
  });
  versions.forEach((button,i)=>button.onclick = ()=>choose(selection,!!i));
  choose(selection,true);
  $(".switch").hidden = false;

  const clamp = n=>Math.min(1,Math.max(0,n));
  function ease(n) { const t=clamp(n); return t*t*(3-2*t); }
  let scrolling = false;
  const opening = $(".opening");
  const trails = all(".trail");
  const backTop = $(".back-top");
  let flight;
  let landing;
  let dockTimer;
  // Look for a nearby gap only after scrolling stops on a narrow screen.
  // Keep the flight control still while the visitor is trying to press it.
  function dock() {
    if (backTop.hidden || flight || backTop.matches(":focus-visible,:active")) return;
    const {left,height} = backTop.getBoundingClientRect();
    if (!height) return;
    const base = innerHeight - parseFloat(getComputedStyle(backTop).bottom);
    const limit = Math.min(190,innerHeight*.27);
    const occupied = [];
    for (const el of all("main :is(h2,h3,p,button,a,summary,video,input), footer a")) {
      const box = el.getBoundingClientRect();
      if (box.right < left-5 || box.top > base || box.bottom < base-height-limit) continue;
      if (el.matches("p,h2,h3")) {
        const text = document.createRange();
        text.selectNodeContents(el);
        for (const line of text.getClientRects()) if (line.right > left-5) occupied.push(line);
      } else occupied.push(box);
    }
    let bottom = base;
    for (const box of occupied.sort((a,b)=>b.bottom-a.bottom)) {
      if (box.bottom > bottom-height-4 && box.top < bottom+4) bottom = box.top-6;
    }
    const frame = $('#flowchart').getBoundingClientRect();
  const constrained = frame.top < base && frame.bottom > base-height && bottom < base-limit && occupied.some(box => box.bottom > base-height && box.top < base);
  backTop.style.visibility = constrained ? "hidden" : "";
  backTop.style.setProperty("--dock",bottom >= base-limit ? (bottom-base)+"px" : "0px");
  }
  // Only the link artwork has a clock. Keep native #top scrolling, focus and
  // cancellation, even on a short trip where the page arrives before Whitey.
  const rider = $(".home-flight",backTop);
  function fly() {
    const {top,left,width} = backTop.getBoundingClientRect();
    const y0 = top + rider.clientHeight/2;
    const reach = Math.min(innerWidth*.32,185);
    const size = Math.min(innerWidth*.24,126);
    const night = page.dataset.theme === "night";
    const sparks = document.createElement("canvas");
    sparks.className = "flight-trail " + (night ? "flight-sparks" : "flight-petals");
    sparks.setAttribute("aria-hidden","true");
    const w = Math.min(460,innerWidth), h = innerHeight;
    const scale = Math.min(devicePixelRatio,2);
    sparks.width = w*scale;
    sparks.height = h*scale;
    sparks.style.width = w+"px";
    sparks.style.height = h+"px";
    const x0 = left+width/2-innerWidth+w;
    const ctx = sparks.getContext("2d");
    if (ctx) {
      ctx.scale(scale,scale);
      ctx.lineCap = "round";
      document.body.append(sparks);
    }
    backTop.classList.add("airborne");
    backTop.classList.toggle("floating",!night);

    const colors = ["#ff654c","#fba52a","#9064ee","#ff749c","#ffce3e"];
    function dash(i,x,y,dx,dy,r) {
      ctx.strokeStyle = colors[i%colors.length];
      ctx.lineWidth = r;
      ctx.beginPath();
      ctx.moveTo(x,y);
      ctx.lineTo(x+dx,y+dy);
      ctx.stroke();
    }

    // Coil, bank away from the edge, then sail up past the top of the board.
    const light = night ? 210 : 100, duration = night ? 1060 : 1860;
    function pose(ms) {
      const t = clamp((ms-light)/duration);
      if (!night) {
        const gust = Math.sin(3.3*Math.PI*t);
        const dx = -reach*ease(t*3.3)*(.78+.31*gust);
        const dy = -(y0+110)*t*(.65+.35*t)+Math.sin(4*Math.PI*t)*12;
        const angle = -6*ease(ms/240)-12*Math.cos(3.3*Math.PI*t)*ease(ms/360);
        const zoom = 1+ease(ms/480)*(size/width-1);
        return {dx,dy,angle,zoom};
      }
      const lift = ease(ms/330);
      const dx = -reach*(.77*Math.sin(Math.PI*t)+.57*t);
      const dy = 7*Math.sin(Math.PI*clamp(ms/light))-(y0+110)*Math.pow(t,1.65);
      const angle = -lift*(59+21*Math.sin(2*Math.PI*t));
      const zoom = 1+ease(t*4)*(size/width-1);
      return {dx,dy,angle,zoom};
    }
    const bloomAt = light+duration*Math.pow((y0-Math.min(148,y0*.32))/(y0+110),1/1.65);
    const bloom = pose(bloomAt);
    function paintSparks(ms) {
      ctx.clearRect(0,0,w,h);
      // Sample earlier positions of the moving tail. This way a slow frame
      // changes neither the spacing nor the lifetime of the sparks.
      for (let i=0;i<18;i++) {
        const age = (ms+19*i)%342;
        if (age>ms) continue;
        const {dx,dy,angle,zoom} = pose(ms-age);
        const a = (angle+153)*Math.PI/180;
        const dist = (ms-age<light ? .43 : .57)*width*zoom;
        const vx = Math.sin(i*7.7)*.11, vy = .17+.07*Math.cos(i*11);
        const x = x0+dx+dist*Math.cos(a)+age*vx;
        const y = y0+dy+dist*Math.sin(a)+age*(vy+.00042*age);
        ctx.globalAlpha = 1-age/342;
        dash(i,x,y,80*vx,8+vy*38,3+i%4);
      }
      const t = clamp((ms-bloomAt)/740);
      if (!t || t===1) return;
      ctx.globalAlpha = 1-t*t;
      for (let i=0;i<30;i++) {
        const a = i*2*Math.PI/30;
        const r = (1-(1-t)**2)*Math.min(112,reach*.65)*(i%2 ? 1 : .65);
        const x = x0+bloom.dx+r*Math.cos(a);
        const y = y0+bloom.dy+r*Math.sin(a)+t*t*56;
        const length = (1-t)*24;
        dash(i,x,y,length*Math.cos(a),length*Math.sin(a),3+i%3);
        if (i%5===0) {
          const ray = Math.sin(Math.PI*t)*7;
          dash(i,x,y-ray,0,2*ray,3);
          dash(i,x-ray,y,2*ray,0,3);
        }
      }
    }
    // Short gusts lift the open umbrella from underneath. A petal turns
    // edge-on on each tumble, then catches the next rising current.
    function paintBreeze(ms,dx,dy,zoom) {
      ctx.clearRect(0,0,w,h);
      const radius = width*zoom*.55;
      const x = x0+dx, y = y0+dy;
      for (let i=0;i<4;i++) {
        const t = (ms/620+i*.25)%1;
        const side = i%2 ? 1 : -1;
        const u = x+side*radius*(.59+t*.8), v = y+radius*(2.3-2.8*t);
        ctx.globalAlpha = Math.sin(Math.PI*t)*.84;
        ctx.strokeStyle = i%3 ? "#64bcd7" : "#9480e2";
        ctx.lineWidth = 2.7;
        ctx.beginPath();
        ctx.moveTo(u-side*12,v+48);
        ctx.bezierCurveTo(u+side*26,v+5,u-side*7,v-21,u-side*10,v-5);
        ctx.quadraticCurveTo(u-side*10,v+4,u,v);
        ctx.stroke();
      }
      for (let i=0;i<16;i++) {
        const t = (ms/930+i*.0625)%1;
        const phase = i*43+t*6;
        const drift = Math.sin(phase*.6)*radius*1.45;
        const px = x+drift+Math.sin(phase)*24;
        const py = y+radius*(3.6-5.9*t);
        ctx.save();
        ctx.translate(px,py);
        ctx.rotate(phase);
        ctx.scale(.32+.7*Math.abs(Math.cos(phase)),.8+i%3*.2);
        ctx.globalAlpha = Math.min(1,ms/230)*Math.sin(Math.PI*t);
        ctx.fillStyle = i%3 ? "#ff93af" : "#ffd36d";
        ctx.strokeStyle = i%3 ? "#be517e" : "#cd8c42";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(0,10);
        ctx.quadraticCurveTo(-13,0,-5,-9);
        ctx.lineTo(-1,-6);
        ctx.lineTo(3,-10);
        ctx.quadraticCurveTo(12,-6,0,10);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }
    const start = performance.now();
    const end = night ? bloomAt+740 : light+duration;
    function frame(now) {
      const ms = Math.max(0,now-start);
      if (ms>=end || !active() || night !== (page.dataset.theme==="night")) return land();
      const {dx,dy,angle,zoom} = pose(ms);
      backTop.classList.toggle("firing",night && ms>=light);
      rider.style.transform = `translate(${dx}px,${dy}px) rotate(${angle}deg) scale(${zoom})`;
      if (ctx) {
        if (night) paintSparks(ms);
        else paintBreeze(ms,dx,dy,zoom);
      }
      flight.frame = requestAnimationFrame(frame);
    }
    flight = {sparks,frame:requestAnimationFrame(frame)};
  }
  function land() {
    clearTimeout(landing);
    clearTimeout(dockTimer);
    if (flight) {
      cancelAnimationFrame(flight.frame);
      flight.sparks.remove();
      flight = null;
      rider.style.removeProperty("transform");
      backTop.classList.remove("airborne","firing","floating");
    }
    const hide = scrollY < Math.max(430,innerHeight*.78);
    if (backTop.hidden !== hide) backTop.hidden = hide;
    if (hide || innerWidth >= 1280) {
      backTop.style.removeProperty("--dock");
      backTop.style.removeProperty("visibility");
    }
    else dockTimer = setTimeout(dock,125);
  }
  $("#flowchart").addEventListener("boardlayout", () => { if (!flight) land(); });
  backTop.addEventListener("click",event=>{
    if (flight || !active() || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    fly();
    scenery();
  });
  function checkArrival() {
    if (flight && scrollY > 1) land();
  }
  if ("onscrollend" in document) document.addEventListener("scrollend",checkArrival);
  function scenery() {
    scrolling = false;
    if (!flight || !active()) land();
    else if (!("onscrollend" in document)) {
      clearTimeout(landing);
      landing = setTimeout(checkArrival,340);
    }
    if (!active()) return;
    const drift = clamp(-opening.getBoundingClientRect().top/620)*68;
    const travel = trails.map(el=>clamp((innerHeight-el.getBoundingClientRect().top)/(innerHeight*.72)));
    opening.style.setProperty("--drift",drift+"px");
    trails.forEach((el,i)=>{
      el.style.setProperty("--flight",travel[i]*100+"%");
      el.style.setProperty("--remaining",1-travel[i]);
    });
  }
  function queueScenery() {
    if (scrolling) return;
    scrolling = true;
    requestAnimationFrame(scenery);
  }
  addEventListener("scroll",queueScenery,{passive:true});
  addEventListener("resize",queueScenery);
  scenery();

  const film = $("#tour");
  const launch = $(".trip-tour");
  const map = $(".map",film);
  const track = $("input",film);
  const play = $(".toggle-film",film);
  // Each chapter has a settled frame for stepping and reduced-motion playback.
  const chapters = [
    {start:0, still:2.9, caption:"Start with a handwritten idea."},
    {start:3.5, still:7.2, caption:"Add a photo and four stops."},
    {start:7.5, still:10.6, caption:"Connect each stop with an arrow."},
    {start:11.5, still:13.4, caption:"Zoom out to see the whole trip."},
    {start:14, still:20.5, caption:"Present saved Spots from Tokyo to Osaka."},
    {start:21, still:22.5, caption:"Make the next board yours."},
  ];
  let time = 0;
  let playing = false;
  let tickId, last;
  const card = $(".postcard",map);
  const title = $("strong",card);
  const images = [
    [$(".postcard svg",map),2.1],[$(".postcard img",map),3.5],
    ...all(".map-note",map).map((note,i)=>[note,4.3+i*.65]),
    [$(".ramen-stop",map),6.6],[$(".map-sparks",map),11.5],
  ];
  const arrows = all(".routes path",map);
  const finale = $(".finale",film);
  const caption = $("p",film);
  const timer = $("time",film);
  const back = $(".step-back",film);
  const next = $(".step-next",film);
  const chapterAt = t => chapters.findLastIndex(chapter=>chapter.start<=t);
  function render(seconds) {
    time = Math.max(0,Math.min(24,seconds));
    const chapter = chapterAt(time);
    const smooth = active();
    const frame = smooth ? time : chapters[chapter].still;
    const progress = (start,length)=>ease((frame-start)/length);
    title.style.clipPath = "inset(0 "+(100-progress(.1,2.1)*100)+"% 0 0)";
    card.classList.toggle("idea",frame<3.5);
    for (const [el,start] of images) el.style.opacity = progress(start,.47);
    arrows.forEach((path,i)=>{
      const amount = progress(7.5+i*.79,.76);
      path.style.opacity = amount > 0 ? 1 : 0;
      path.style.strokeDashoffset = 1-amount;
    });

    // Finish framing the board before the first arrow. Hold it still until all three land.
    const wide = progress(3.1,3.75);
    let scale = 2.7-1.7*wide-.13*progress(11.5,1.6);
    let x=50, y=59-9*progress(2.4,1.8);
    if (chapter>=4) {
      let from = [50,50];
      places.forEach(([toX,toY],i)=>{
        const t = smooth ? ease((time-14-1.75*i)/.8) : Number(time>=14+1.75*i);
        x += (toX-from[0])*t;
        y += (toY-from[1])*t;
        if (i===0) scale += 1.72*t;
        from = [toX,toY];
      });
    }
    map.style.transform = view(scale,x,y);
    const fade = progress(21,.72);
    map.style.opacity = 1-fade;
    finale.style.opacity = fade;
    if (caption.textContent !== chapters[chapter].caption) caption.textContent = chapters[chapter].caption;
    track.value = time.toFixed(1);
    const label = Math.floor(time)+" / 24s";
    if (timer.textContent !== label) timer.textContent = label;
    back.disabled = chapter === 0;
    next.disabled = chapter === chapters.length-1;
    const action = playing ? "Pause" : time===24 ? "Replay" : "Play";
    if (play.textContent !== action) play.textContent = action;
  }
  function tick(now) {
    const elapsed = (now-last)/1000;
    last = now;
    render(time+elapsed);
    if (time >= 24) running(false);
    else tickId = requestAnimationFrame(tick);
  }
  function running(on) {
    cancelAnimationFrame(tickId);
    playing = on;
    render(on && time===24 ? 0 : time);
    if (on) {
      last = performance.now();
      tickId = requestAnimationFrame(tick);
    }
  }
  function seek(t) { running(false); render(t); }
  launch.onclick = ()=>{
    pauseOthers();
    film.showModal();
    render(0);
    running(active());
    play.focus();
  };
  if (film.showModal) launch.hidden = false;
  play.onclick = ()=>running(!playing);
  $(".close-tour").onclick = ()=>film.close();
  film.addEventListener("close",()=>running(false));
  next.onclick = ()=>seek(chapters[chapterAt(time)+1].still);
  back.onclick = ()=>seek(chapters[chapterAt(time)-1].still);
  track.oninput = ()=>seek(Number(track.value));
  document.addEventListener("visibilitychange",()=>{ if (document.hidden && playing) running(false); });
  new MutationObserver(()=>{
    if (!active() && film.open) running(false);
    scenery();
  }).observe(document.documentElement,{attributes:true,attributeFilter:["data-motion"]});
})();
