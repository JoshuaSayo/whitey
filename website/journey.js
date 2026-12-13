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
  const guide = $(".pen-paw");
  $(".word").append(guide);
  const browse = all(".experiments button");
  const demos = all(".scenes article");
  $("#discover").hidden = false;
  $(".demo-nav").hidden = false;
  browse.forEach((button, i) => {
    button.onclick = () => {
      browse.forEach((el, n) => el.setAttribute("aria-pressed", String(i === n)));
      demos.forEach((el, n) => el.hidden = i !== n);
      if (matchMedia("(max-width: 850px)").matches && demos[i].getBoundingClientRect().bottom > innerHeight) {
        $(".experiments").scrollIntoView({block:"start"});
      }
    };
  });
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
  const places = [[19,22,"Tokyo"],[78,20,"Kyoto"],[80,77,"Osaka"]];
  function view(scale,x=50,y=50) {
    return "scale("+scale+") translate("+(50-x)+"%, "+(50-y)+"%)";
  }
  function stop(n) {
    const [x,y,name] = places[n];
    $(".map",spots.frame).style.transform = view(2.4,x,y);
    spots.status.value = (n+1)+" / 3 · "+name;
    spots.buttons[0].disabled = n === 0;
    spots.buttons[1].textContent = n===2 ? "Start again" : "Next stop";
    spots.buttons[0].onclick = ()=>stop(Math.max(0,n-1));
    spots.buttons[1].onclick = ()=>stop((n+1)%3);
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
  function scenery() {
    scrolling = false;
    if (!active()) return;
    const y = Math.min(620,Math.max(0,-opening.getBoundingClientRect().top));
    opening.style.setProperty("--drift",y*.11+"px");
    for (const el of trails) {
      const t = clamp((innerHeight-el.getBoundingClientRect().top)/(innerHeight*.72));
      el.style.setProperty("--flight",t*100+"%");
    }
  }
  addEventListener("scroll",()=>{
    if (scrolling || !active()) return;
    scrolling = true;
    requestAnimationFrame(scenery);
  },{passive:true});
  scenery();

  const film = $("#tour");
  const launch = $(".watch");
  const map = $(".map",film);
  const track = $("input",film);
  const play = $(".toggle-film",film);
  const captions = [
    "Start with a handwritten idea.",
    "Add a photo and a few sticky notes.",
    "Draw connections between stops.",
    "Zoom out to see the whole journey.",
    "Present saved Spots from Tokyo to Osaka.",
    "Make the next board yours.",
  ];
  let time = 0;
  let playing = false;
  let tickId, last;
  const frames = [
    [".postcard strong",.3],[".postcard svg",2.5],[".postcard img",4],
    [".one",4.5],[".two",5.2],[".three",6],[".four",6.6],[".ramen-stop",7],
    [".ticket",7.4],[".rail-stop",7.7],[".routes",8]
  ].map(([selector,start])=>[$(selector,map),start]);
  function render(seconds) {
    time = Math.max(0,Math.min(24,seconds));
    const chapter = Math.min(5,Math.floor(time/4));
    const smooth = active();
    const progress = (start,length)=>smooth ? ease((time-start)/length) : Number(time>=Math.floor(start/4)*4);
    // Reveal the written title, drop in the pictures, then pull the camera back.
    for (const [el,start] of frames) {
      const amount = progress(start,start===.3 ? 2.3 : .75);
      if (el.tagName === "STRONG") el.style.clipPath = "inset(0 "+(100-amount*100)+"% 0 0)";
      else el.style.opacity = amount;
    }
    $(".postcard",film).classList.toggle("idea",time<4);
    $(".routes path",film).style.strokeDashoffset = (1-progress(8,3))*1600;
    const reveal = progress(2.6,2.7);
    const wide = progress(4.2,4.1);
    const close = progress(11,2.1);
    let x=50, y=59-9*reveal, scale=2.8-.62*reveal-1.08*wide-.1*close;
    if (time >= 16) {
      const a = progress(16,.9), b = progress(17.25,.85), c = progress(18.55,.9);
      scale=1+1.35*a;
      x=50-31*a+59*b+2*c;
      y=50-28*a-2*b+57*c;
      if (!smooth) [x,y] = places[Math.min(2,Math.floor((time-16)/1.33))];
    }
    map.style.transform=view(scale,x,y);
    const end = progress(20,1);
    map.style.opacity = 1-end;
    $(".finale",film).style.opacity = end;
    const caption = $("p",film);
    if (caption.textContent !== captions[chapter]) caption.textContent = captions[chapter];
    track.value = time.toFixed(1);
    $("time",film).textContent = Math.floor(time)+" / 24s";
    $(".step-back",film).disabled = chapter === 0;
    $(".step-next",film).disabled = chapter === 5;
    play.textContent = playing ? "Pause" : time===24 ? "Replay" : "Play";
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
  $(".step-next").onclick = ()=>seek(Math.min(5,Math.floor(time/4)+1)*4+3.8);
  $(".step-back").onclick = ()=>seek(Math.max(0,Math.floor(time/4)-1)*4+3.8);
  track.oninput = ()=>seek(Number(track.value));
  document.addEventListener("visibilitychange",()=>{ if (document.hidden && playing) running(false); });
  new MutationObserver(()=>{
    if (!active() && film.open) running(false);
    scenery();
  }).observe(document.documentElement,{attributes:true,attributeFilter:["data-motion"]});
})();
