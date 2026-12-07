// Whitey website: small progressive enhancements. The page works without this file.

/** Josh's Ko-fi page. Change this one line when the page exists. */
const KOFI_URL = "https://ko-fi.com/deuswa";
const REPO = "JoshuaSayo/whitey";

const ua = navigator.userAgent;
const isAndroid = /Android/i.test(ua);
const isApple = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Ko-fi links
for (const a of document.querySelectorAll("[data-kofi]")) a.href = KOFI_URL;

// On an Android phone or tablet, the main download buttons offer the Android app.
if (isAndroid) {
  document.documentElement.classList.add("is-android");
  for (const s of document.querySelectorAll("[data-download-label]")) s.textContent = "Download for Android";
  for (const p of document.querySelectorAll("[data-also-on]")) p.textContent = "Also for Windows 10 and 11 PCs";
}

// Download buttons point straight at the latest installer and APK when GitHub answers.
(async function latestRelease() {
  const cacheKey = "whitey.latest.v4";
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
      const pick = (re) => {
        const a = (data.assets || []).find((x) => re.test(x.name));
        // GitHub lists each file's SHA-256 as digest: "sha256:…".
        const sha256 = a && /^sha256:[0-9a-f]{64}$/.test(a.digest || "") ? a.digest.slice(7) : null;
        return a ? { url: a.browser_download_url, size: a.size, sha256 } : null;
      };
      // android.apk is for 64-bit phones (nearly all); android-32bit.apk for older ones.
      rel = {
        version: data.tag_name.replace(/^v/, ""),
        exe: pick(/x64-setup\.exe$/i),
        apk: pick(/android\.apk$/i),
        apk32: pick(/android-32bit\.apk$/i),
      };
      sessionStorage.setItem(cacheKey, JSON.stringify(rel));
    } catch {
      return; // the links already go to the releases page
    }
  }
  const mb = (f) => Math.max(1, Math.round(f.size / 1e6));
  const main = isAndroid ? rel.apk : rel.exe;
  if (main) for (const a of document.querySelectorAll("[data-download]")) a.href = main.url;
  if (rel.apk) for (const a of document.querySelectorAll("[data-download-android]")) a.href = rel.apk.url;
  if (rel.apk32) for (const a of document.querySelectorAll("[data-download-android-32]")) a.href = rel.apk32.url;
  if (rel.exe?.sha256) {
    for (const c of document.querySelectorAll("[data-sha256-exe]")) c.textContent = rel.exe.sha256;
    for (const a of document.querySelectorAll("[data-virustotal-exe]")) a.href = `https://www.virustotal.com/gui/file/${rel.exe.sha256}`;
  }

  let line = null;
  if (isApple) line = "Whitey is for Windows PCs and Android phones and tablets. There's no iPhone, iPad or Mac version yet.";
  else if (isAndroid && rel.apk) line = `Version ${rel.version} · Android 7 and newer · ${mb(rel.apk)} MB · free forever`;
  else if (!isAndroid && rel.exe) line = `Version ${rel.version} · Windows 10 & 11 · ${mb(rel.exe)} MB · free forever`;
  if (line) for (const p of document.querySelectorAll("[data-release-line]")) p.textContent = line;
  if (rel.apk)
    for (const p of document.querySelectorAll("[data-android-line]"))
      p.textContent = `Version ${rel.version} · Android 7 and newer · ${mb(rel.apk)} MB · free forever`;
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
  const targets = document.querySelectorAll(".scrap, .feature, .mini-grid li, .card, .trust-paper, .story, .support-card, .faq-list details, .pin-section > *, .android-section > *");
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
        await navigator.share({ title: "Whitey", text: "A free, calm whiteboard for Windows and Android", url });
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
