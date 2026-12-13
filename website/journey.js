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
  let takeoff = 0;
  let landing;
  let dockTimer;
  // Look for a nearby gap only after scrolling stops on a narrow screen.
  // Keep the flight control still while the visitor is trying to press it.
  function dock() {
    if (backTop.hidden || takeoff || backTop.matches(":focus-visible,:active")) return;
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
    backTop.style.setProperty("--dock",bottom >= base-limit ? (bottom-base)+"px" : "0px");
  }
  function land() {
    clearTimeout(landing);
    clearTimeout(dockTimer);
    if (takeoff) {
      takeoff = 0;
      backTop.classList.remove("airborne");
    }
    const hide = scrollY < Math.max(430,innerHeight*.78);
    if (backTop.hidden !== hide) backTop.hidden = hide;
    if (hide || innerWidth >= 1280) backTop.style.removeProperty("--dock");
    else dockTimer = setTimeout(dock,125);
  }
  backTop.addEventListener("click",event=>{
    // Leave scrolling, keyboard focus and interruption to the native #top link.
    if (!active() || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    takeoff = scrollY;
    backTop.classList.add("airborne");
    scenery();
  });
  function scenery() {
    scrolling = false;
    const y = Math.max(0,scrollY);
    if (takeoff && active() && y > 1) {
      const t = clamp(1-y/takeoff);
      const arc = Math.sin(t*Math.PI);
      backTop.style.setProperty("--arc", -arc*Math.min(108,innerWidth*.14)+"px");
      backTop.style.setProperty("--rise", -t*(innerHeight-36)+"px");
      backTop.style.setProperty("--bank", -29-14*arc+"deg");
      backTop.style.setProperty("--flight-opacity",clamp((1-t)*7));
      // Restore the button if a wheel gesture or touch cancels the trip.
      clearTimeout(landing);
      landing = setTimeout(land,220);
    } else {
      land();
    }
    if (!active()) return;
    const drift = clamp(-opening.getBoundingClientRect().top/620)*68;
    const travel = trails.map(el=>clamp((innerHeight-el.getBoundingClientRect().top)/(innerHeight*.72)));
    opening.style.setProperty("--drift",drift+"px");
    trails.forEach((el,i)=>{
      el.style.setProperty("--flight",travel[i]*100+"%");
      const remaining = Number(el.style.getPropertyValue("--remaining") || 1);
      if (remaining > 0) el.style.setProperty("--remaining",1-travel[i]);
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
  const launch = $(".watch");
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
