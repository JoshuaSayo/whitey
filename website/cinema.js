// The picker only needs cover art. Assign a single film URL on a play gesture,
// and detach it on exit so the browser can stop an unfinished transfer.
(() => {
  const dialog = $("#cinema");
  const launch = $(".cinema-launch");
  if (!dialog.showModal) return;

  const choices = $("#cinema-choices");
  const screen = $("#cinema-screen");
  const boards = $("#cinema-boards");
  const error = $("#cinema-error");
  const title = $("#cinema-title");
  const homeTitle = [...title.childNodes];
  const back = $(".cinema-back", dialog);
  const close = $(".cinema-close", dialog);
  const video = $("video", screen);
  const chapters = $("select", screen);
  const captions = $("#cinema-cc");
  const replay = $("#cinema-replay");
  const directory = "/media/film/";
  const flight = [
    [0, "Ink to mind map"],
    [6, "Pose a hand"],
    [10, "Sketch on the board"],
    [12, "Sticky connectors"],
    [18, "Mark up PDF pages"],
    [24, "Plan a storyboard"],
    [30, "Fly over Fuji"],
    [38, "Take the board along"],
  ];
  const night = [
    [0, "Science club"],
    [2, "The missing rings"],
    [4, "Link notes to frames"],
    [10, "Pin and sketch"],
    [16, "Find the last task"],
    [22, "Present with Spotlight"],
    [26, "A different angle"],
    [30, "Meet Whitey"],
  ];
  // In the combined cut the pencil wipe at 0:44 replaces the first end title.
  const films = {
    "paper-flight": { title: "Paper Flight", scenes: [...flight, [44, "Meet Whitey"]] },
    "night-class": { title: "Night Class", scenes: night },
    "two-stories": { title: "Two stories", scenes: [...flight, ...night.map(([t, text]) => [44 + t, text])] },
  };
  let current = null;
  let cc = false;

  function panel(selected, label) {
    for (const part of [choices, screen, boards, error]) part.hidden = part !== selected;
    back.hidden = selected === choices;
    captions.hidden = selected !== screen;
    if (label) title.textContent = label;
    else title.replaceChildren(...homeTitle);
    for (const image of all("img[data-cover]", selected)) {
      image.src = directory + image.dataset.cover + ".webp";
      delete image.dataset.cover;
    }
    dialog.scrollTop = 0;
  }

  function clearFilm() {
    if (!current) return;
    current = null;
    video.pause();
    video.removeAttribute("src");
    video.removeAttribute("poster");
    video.replaceChildren();
    video.load();
  }

  function library() {
    const selected = current && $("[data-film='" + current + "']", choices);
    clearFilm();
    panel(choices);
    (selected || $(".cinema-play", choices)).focus({ preventScroll: true });
  }

  function projects() {
    video.pause();
    panel(boards, "Try the boards");
    $("span", replay).textContent = !current ? "Choose a film" : video.ended ? "Play again" : "Resume film";
    $(".cinema-board", boards).focus({ preventScroll: true });
  }

  function showError() {
    if (!current || !dialog.open) return;
    $("a", error).href = directory + current + ".mp4";
    panel(error, "Playback unavailable");
    $("#cinema-retry").focus({ preventScroll: true });
  }

  function play() {
    const file = current;
    video.play().catch((reason) => {
      // A close or a quick switch interrupts play(). Browser playback
      // restrictions still leave native controls available.
      if (current !== file || reason.name === "AbortError") return;
      if (reason.name === "NotAllowedError") video.focus({ preventScroll: true });
      else showError();
    });
  }

  function watch(key) {
    clearFilm();
    current = key;
    const film = films[key];
    panel(screen, film.title);
    const options = film.scenes.map(([at, text]) => {
      const time = Math.floor(at / 60) + ":" + String(at % 60).padStart(2, "0");
      return new Option(time + "  " + text, at);
    });
    chapters.replaceChildren(...options);
    chapters.disabled = true;
    captions.disabled = false;
    captions.setAttribute("aria-label", "English captions");
    captions.setAttribute("aria-pressed", String(cc));
    const track = document.createElement("track");
    track.kind = "captions";
    track.srclang = "en";
    track.label = "English";
    track.src = directory + key + ".vtt";
    track.onerror = () => {
      if (track.parentNode !== video) return;
      captions.disabled = true;
      captions.setAttribute("aria-label", "Captions unavailable");
      captions.setAttribute("aria-pressed", "false");
    };
    video.append(track);
    track.track.mode = cc ? "showing" : "hidden";
    video.setAttribute("aria-label", film.title);
    const poster = key === "two-stories" ? "paper-flight" : key;
    video.poster = directory + poster + ".webp";
    const mp4 = video.canPlayType('video/mp4; codecs="avc1.64001f, mp4a.40.2"');
    const smaller = navigator.connection?.saveData && video.canPlayType('video/webm; codecs="vp9, opus"');
    video.src = directory + key + (mp4 && !smaller ? ".mp4" : ".webm");
    play();
    video.focus({ preventScroll: true });
  }

  for (const button of all("[data-film]", choices)) button.onclick = () => watch(button.dataset.film);
  for (const button of all(".cinema-projects", dialog)) button.onclick = projects;
  $("#cinema-retry").onclick = () => watch(current);
  replay.onclick = () => {
    if (!current) return library();
    panel(screen, films[current].title);
    if (video.ended) video.currentTime = 0;
    play();
    video.focus({ preventScroll: true });
  };
  video.addEventListener("error", () => {
    if (video.error) showError();
  });
  video.addEventListener("ended", () => {
    if (current && dialog.open && video.ended) {
      if (document.fullscreenElement === video) document.exitFullscreen().catch(() => {});
      projects();
    }
  });
  function updateSeeking() {
    // A server without byte ranges may report a duration but only accept a seek to zero.
    if (!current) return;
    const ranges = video.seekable;
    chapters.disabled =
      !ranges.length || ranges.end(ranges.length - 1) < Number(chapters.lastElementChild.value);
  }
  for (const event of ["loadedmetadata", "progress", "canplay"]) video.addEventListener(event, updateSeeking);
  video.addEventListener("timeupdate", () => {
    if (!current) return;
    const i = films[current].scenes.findLastIndex(([at]) => at <= video.currentTime);
    if (i >= 0 && i !== chapters.selectedIndex) chapters.selectedIndex = i;
  });
  chapters.onchange = () => {
    video.currentTime = Number(chapters.value);
    play();
  };
  function syncCaptions() {
    const track = video.textTracks[0];
    if (!track || !current || captions.disabled) return;
    cc = track.mode === "showing";
    captions.setAttribute("aria-pressed", String(cc));
  }
  // Track changes made in the native controls also apply to the next film.
  video.textTracks.onchange = syncCaptions;
  captions.onclick = () => {
    const track = video.textTracks[0];
    track.mode = track.mode === "showing" ? "hidden" : "showing";
    syncCaptions();
  };
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) video.pause();
  });

  back.onclick = library;
  $('a[href="#download"]', boards).onclick = (event) => {
    if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) dialog.close("download");
  };
  close.onclick = () => dialog.close();
  // A pointer drag starting on the timeline must never dismiss the player.
  function outside(event) {
    const r = dialog.getBoundingClientRect();
    return (
      event.target === dialog &&
      (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom)
    );
  }
  let onBackdrop = false;
  dialog.onpointerdown = (event) => {
    onBackdrop = outside(event);
  };
  dialog.onclick = (event) => {
    if (onBackdrop && outside(event)) dialog.close();
  };
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    clearFilm();
    const target = dialog.returnValue === "download" ? $("#download") : launch;
    target.focus({ preventScroll: true });
  });
  launch.onclick = () => {
    pauseOthers();
    dialog.returnValue = "";
    panel(choices);
    dialog.showModal();
    $(".cinema-play", choices).focus({ preventScroll: true });
  };
  launch.hidden = false;
})();
