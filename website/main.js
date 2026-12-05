// Whitey website: small progressive enhancements. The page works without this file.

/** Josh's Ko-fi page. Change this one line when the page exists. */
const KOFI_URL = "https://ko-fi.com/deuswa";
const REPO = "JoshuaSayo/whitey";

const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Ko-fi links
for (const a of document.querySelectorAll("[data-kofi]")) a.href = KOFI_URL;

// Download buttons point straight at the latest installer when GitHub answers.
(async function latestRelease() {
  const cacheKey = "whitey.latest";
  let rel = null;
  try {
    rel = JSON.parse(sessionStorage.getItem(cacheKey) || "null");
  } catch {}
  if (!rel) {
    try {
      const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
        headers: { Accept: "application/vnd.github+json" },
      });
      if (!res.ok) return;
      const data = await res.json();
      const exe = (data.assets || []).find((a) => /x64-setup\.exe$/i.test(a.name));
      if (!exe) return;
      rel = { version: data.tag_name.replace(/^v/, ""), url: exe.browser_download_url, size: exe.size };
      sessionStorage.setItem(cacheKey, JSON.stringify(rel));
    } catch {
      return; // the links already go to the releases page
    }
  }
  const mb = Math.max(1, Math.round(rel.size / 1e6));
  for (const a of document.querySelectorAll("[data-download]")) a.href = rel.url;
  for (const p of document.querySelectorAll("[data-release-line]"))
    p.textContent = isMobile
      ? `Whitey is for Windows PCs. Open this page on your computer to install version ${rel.version}.`
      : `Version ${rel.version} · Windows 10 & 11 · ${mb} MB · free forever`;
})();

// Videos load and play only while on screen.
const videos = document.querySelectorAll("video.lazy-video");
function loadVideo(v) {
  if (v.dataset.loaded) return;
  v.dataset.loaded = "1";
  for (const s of v.querySelectorAll("source[data-src]")) s.src = s.dataset.src;
  v.load();
}
if (reduceMotion) {
  // No autoplay: tap a clip to play it.
  for (const v of videos) {
    v.controls = true;
    v.addEventListener("play", () => loadVideo(v), { once: true });
    v.preload = "none";
    for (const s of v.querySelectorAll("source[data-src]")) s.src = s.dataset.src;
  }
} else if ("IntersectionObserver" in window) {
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        const v = e.target;
        if (e.isIntersecting) {
          loadVideo(v);
          v.play().catch(() => {});
        } else if (!v.paused) v.pause();
      }
    },
    { rootMargin: "200px 0px", threshold: 0.15 },
  );
  for (const v of videos) io.observe(v);
} else {
  for (const v of videos) {
    loadVideo(v);
    v.autoplay = true;
  }
}

// Gentle reveal on scroll.
if (!reduceMotion && "IntersectionObserver" in window) {
  const targets = document.querySelectorAll(".scrap, .feature, .mini-grid li, .card, .trust-paper, .story, .support-card, .faq-list details, .pin-section > *");
  const ro = new IntersectionObserver(
    (entries) => {
      for (const e of entries)
        if (e.isIntersecting) {
          e.target.classList.add("in");
          ro.unobserve(e.target);
        }
    },
    { threshold: 0.12 },
  );
  for (const t of targets) {
    t.classList.add("reveal");
    ro.observe(t);
  }
}

// Share / copy link
function toast(msg) {
  const t = document.createElement("div");
  t.className = "toast";
  t.setAttribute("role", "status");
  t.textContent = msg;
  document.body.append(t);
  setTimeout(() => t.remove(), 2200);
}
for (const b of document.querySelectorAll("[data-share]")) {
  b.addEventListener("click", async () => {
    const url = location.origin + "/";
    if (navigator.share) {
      try {
        await navigator.share({ title: "Whitey", text: "A free, calm whiteboard for Windows", url });
        return;
      } catch {}
    }
    try {
      await navigator.clipboard.writeText(url);
      toast("Link copied. Thank you!");
    } catch {
      toast(url);
    }
  });
}
