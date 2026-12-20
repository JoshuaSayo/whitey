// The static page keeps all the feature descriptions and release links without JS.
const $ = (selector, root = document) => root.querySelector(selector);
const all = (selector, root = document) => Array.from(root.querySelectorAll(selector));
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
const motion = $(".motion");
const page = document.documentElement;

// The head script resolves the first palette before the page can flash white.
const skySwitch = $(".sky-switch");
const darkSky = matchMedia("(prefers-color-scheme: dark)");
let changingSky;
function setSky(theme, animate = true) {
  if (animate && page.dataset.motion === "on") {
    clearTimeout(changingSky);
    page.classList.add("changing-sky");
    changingSky = setTimeout(()=>page.classList.remove("changing-sky"),1600);
  }
  const night = theme === "night";
  page.dataset.theme = theme;
  $('meta[name="theme-color"]').content = night ? "#10132f" : "#fffefa";
  skySwitch.setAttribute("aria-checked",String(night));
  skySwitch.title = night ? "Switch to daylight" : "Switch to night";
}
setSky(page.dataset.theme,false);
skySwitch.hidden = false;
skySwitch.onclick = ()=>{
  const theme = page.dataset.theme === "night" ? "day" : "night";
  setSky(theme);
  page.dataset.skyChoice = "manual";
  try { localStorage.setItem("whitey.theme",theme); } catch {}
};
darkSky.addEventListener("change",()=>{
  if (!page.dataset.skyChoice) setSky(darkSky.matches ? "night" : "day");
});

function setMotion(on) {
  // The initial static state shows the completed illustrations, including without JS.
  // A manual pause freezes the current frame, so a train can resume mid-journey.
  if (on) page.dataset.motion = "on";
  else if (page.dataset.motion) page.dataset.motion = "paused";
  const label = on ? "Pause animations" : "Play animations";
  motion.title = label;
  motion.setAttribute("aria-label", label);
}
let paused = false;
try { paused = localStorage.getItem("whitey.pauseMotion") === "1"; } catch {}
setMotion(!reduceMotion.matches && !paused);
motion.hidden = false;
motion.addEventListener("click", () => {
  paused = page.dataset.motion === "on";
  setMotion(!paused);
  try { localStorage.setItem("whitey.pauseMotion", paused ? "1" : "0"); } catch {}
});
reduceMotion.addEventListener("change", () => {
  delete page.dataset.motion;
  setMotion(!reduceMotion.matches && !paused);
});

if ("IntersectionObserver" in window) {
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) entry.target.classList.toggle("in-view", entry.isIntersecting);
  });
  all(".opening, #playground, .section").forEach((el) => observer.observe(el));
} else {
  all(".opening, #playground, .section").forEach((el) => el.classList.add("in-view"));
}

if (/Android/i.test(navigator.userAgent)) {
  for (const group of all(".platforms")) group.prepend(group.querySelector("#android, :scope > [data-apk]"));
  $(".hero [data-apk]").className = "btn primary";
  $(".hero [data-apk]").dataset.preferred = "true";
  $(".hero [data-exe]").className = "btn outline";
}

const releases = "https://github.com/JoshuaSayo/whitey/releases";
const releaseApi = "https://api.github.com/repos/JoshuaSayo/whitey/releases";

if (/Linux (?:x86_64|amd64)/i.test(navigator.userAgent) && !/Android|CrOS/i.test(navigator.userAgent)) {
  $(".hero [data-exe]").hidden = true;
  $(".hero [data-exe]").classList.remove("primary");
  $(".hero [data-linux]").classList.add("primary");
  $(".hero [data-linux]").dataset.preferred = "true";
  $(".hero [data-linux]").hidden = false;
}

// Keep the guide and release links until an exact public file is available.
function download(release, type, suffix) {
  const tag = release.tag_name;
  const name = "Whitey_" + tag.slice(1) + "_" + suffix;
  const url = releases + "/download/" + tag + "/" + name;
  const file = release.assets.find(asset => asset?.name === name);
  if (file?.browser_download_url !== url || !Number.isSafeInteger(file.size) || file.size <= 0 ||
      !/^sha256:[a-f0-9]{64}$/.test(file.digest)) return false;
  for (const link of all("[data-" + type + "]")) link.href = url;
  const meta = $('[data-meta="' + type + '"]');
  if (meta) meta.textContent = "· " + tag + " · " + Math.max(1, Math.round(file.size / 1e6)) + " MB";
  const hash = file.digest.slice(7);
  if (type === "exe") {
    $("#digest code").textContent = hash;
    $("#digest a").href = "https://www.virustotal.com/gui/file/" + hash;
    $("#digest").hidden = false;
  }
  if (type === "flatpak") {
    $("[data-install]").textContent = "flatpak install --user --or-update ./" + name;
    $("[data-linux-digest]").textContent = hash;
    $("[data-linux-source]").href = releases + "/tag/" + tag;
    $("#linux h3 span").hidden = !release.prerelease;
    $("[data-guide]").hidden = true;
    $("[data-flatpak]").hidden = $("[data-package]").hidden = false;
  }
  return true;
}

$("[data-copy-install]").onclick = async () => {
  const code = $("[data-install]");
  const status = $("[data-copy-result]");
  try {
    await navigator.clipboard.writeText(code.textContent);
    status.textContent = "Copied";
  } catch {
    window.getSelection()?.selectAllChildren(code);
    status.textContent = "Use Copy on the selected text.";
  }
};

async function updateDownloads() {
  try {
    const res = await fetch(releaseApi + "/latest");
    if (!res.ok) return;
    const release = await res.json();
    const tag = release.tag_name;
    if (release.draft !== false || release.prerelease !== false ||
        !/^v\d+\.\d+\.\d+$/.test(tag) || !Array.isArray(release.assets)) return;
    const windows = download(release, "exe", "x64-setup.exe");
    const android = download(release, "apk", "android.apk");
    const older = download(release, "apk32", "android-32bit.apk");
    const note = $("#release-note");
    // While the new draft is being verified, keep the public Linux beta reachable.
    if (tag === "v0.1.48") {
      $("#stable-note").hidden = !(windows && android && older);
      const preview = await fetch(releaseApi + "/tags/v0.2.0-beta.1");
      if (!preview.ok) return;
      const beta = await preview.json();
      if (beta.draft === false && beta.prerelease === true && beta.tag_name === "v0.2.0-beta.1" &&
          Array.isArray(beta.assets)) download(beta, "flatpak", "x86_64.flatpak");
      return;
    }
    const linux = download(release, "flatpak", "x86_64.flatpak");
    if (windows && android && older && linux && tag === "v" + note.dataset.version) note.hidden = false;
  } catch {
    // The static guide and links still work without release metadata.
  }
}
updateDownloads();

const menu = $(".menu");
menu.hidden = false;
function openMenu(open) {
  menu.setAttribute("aria-expanded", String(open));
  $("use", menu).setAttribute("href", open ? "#i-close" : "#i-menu");
}
document.addEventListener("click", (event) => {
  const opening = menu.contains(event.target) && menu.getAttribute("aria-expanded") !== "true";
  openMenu(opening);
  if (opening && !event.detail) $("#nav a").focus();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && menu.getAttribute("aria-expanded") === "true") {
    openMenu(false);
    menu.focus();
  }
});
$("header").addEventListener("focusout", (event) => {
  if (!event.currentTarget.contains(event.relatedTarget)) openMenu(false);
});

const groups = all(".categories a");
const allTools = $('.categories a[href="#all-tools"]');
allTools.hidden = false;
const players = all("video");
function pauseOthers(playing) {
  for (const player of players) if (player !== playing) player.pause();
}
function showGroup(selected) {
  pauseOthers();
  for (const group of groups) {
    const active = group === selected;
    if (active) group.setAttribute("aria-current", "true");
    else group.removeAttribute("aria-current");
    if (group !== allTools) $(group.hash).hidden = !active && selected !== allTools;
  }
}
function groupFromHash() {
  const link = groups.find((group) => group.hash === location.hash);
  if (link) {
    showGroup(link);
    $(link.hash).scrollIntoView({ block: "start" });
  }
}
for (const group of groups) {
  group.addEventListener("click", (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    showGroup(group);
    // Keep the navigation in view when switching to another recording.
    if (location.protocol !== "file:") history.replaceState(null, "", group.hash);
  });
}
window.addEventListener("hashchange", groupFromHash);
showGroup(groups.find((group) => group.hash === location.hash) || groups[0]);
for (const reel of all(".reel")) {
  const buttons = all(".clips button", reel);
  const media = all(".screen > *", reel);
  function pick(index) {
    pauseOthers();
    media.forEach((item, n) => {
      item.hidden = n !== index;
      buttons[n].setAttribute("aria-pressed", String(index === n));
    });
  }
  buttons.forEach((button, n) => button.addEventListener("click", () => {
    pick(n);
    if (page.dataset.motion === "on" && media[n] instanceof HTMLVideoElement) {
      media[n].play().catch(() => {}); // Controls remain available.
    }
  }));
  for (const link of all("[data-watch]", reel.closest(".feature") || reel)) {
    const index = media.findIndex(item => item.id === link.dataset.watch);
    const video = media[index];
    if (!(video instanceof HTMLVideoElement)) continue;
    link.addEventListener("click", event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      pick(index);
      video.scrollIntoView({block:"center", behavior:"instant"});
      video.focus({preventScroll:true});
      video.currentTime = 0;
      video.play().catch(() => {}); // The viewer can still use the native controls.
    });
  }
  pick(0);
  reel.classList.add("enhanced");
  $(".clips", reel).hidden = false;
}
for (const video of players) video.addEventListener("play", () => pauseOthers(video));
if ("IntersectionObserver" in window) {
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) if (!entry.isIntersecting) entry.target.pause();
  });
  players.forEach((video) => observer.observe(video));
}

const preview = $("#preview");
if (preview.showModal) {
  const magnify = $(".inspect", preview);
  const picture = $("figure", preview);
  function zoomPreview(on) {
    magnify.setAttribute("aria-pressed", String(on));
    magnify.textContent = on ? "Fit image" : "Zoom in";
    picture.classList.toggle("full-size", on);
    picture.scrollTo(0, 0);
  }
  magnify.onclick = () => zoomPreview(!picture.classList.contains("full-size"));
  let opener;
  preview.addEventListener("close", () => {
    opener?.focus({ preventScroll: true });
    opener = null;
  });
  for (const link of all(".template, .still, .album-view, a[href^='/media/']:not([download])")) {
    if (!/\.(?:png|jpe?g|webp|gif)$/i.test(link.pathname)) continue;
    link.setAttribute("aria-haspopup", "dialog");
    link.addEventListener("click", (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      opener = link;
      const title = link.dataset.title || $("h3", link)?.textContent || $("img", link)?.alt || link.textContent.trim();
      $("#template-name").textContent = title;
      $("img", preview).src = link.href;
      $("img", preview).alt = $("p", link)?.textContent || title;
      zoomPreview(false);
      preview.showModal();
      $('[aria-label="Close preview"]', preview).focus({ preventScroll: true });
    });
  }
  $('[aria-label="Close preview"]', preview).addEventListener("click", () => preview.close());
  preview.addEventListener("click", (event) => {
    if (event.target === preview) preview.close();
  });
}

const share = $("[data-share]");
share.hidden = false;
share.addEventListener("click", async () => {
  const url = $('link[rel="canonical"]').href;
  if (navigator.share) {
    try {
      await navigator.share({ title: "Whitey", url });
      return;
    } catch (error) {
      if (error.name === "AbortError") return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    $("#status").textContent = "Link copied.";
  } catch {
    $("#status").textContent = url;
  }
});
