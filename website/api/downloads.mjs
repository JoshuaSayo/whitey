// Shields.io endpoint for the README badge: total Windows and Android installer
// downloads from GitHub releases. Update checks (latest.json), signatures and
// checksums are left out. Installer counts still include in-app updates.
const repo = "JoshuaSayo/whitey";
const installer = /(x64-setup\.exe|android(-32bit)?\.apk)$/i;

async function countInstallers() {
  let total = 0;
  for (let page = 1; page <= 10; page++) {
    const answer = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=100&page=${page}`, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "whitey-download-badge" },
    });
    if (!answer.ok) throw new Error(String(answer.status));
    const releases = await answer.json();
    for (const release of releases) {
      if (release.draft) continue;
      for (const asset of release.assets) if (installer.test(asset.name)) total += asset.download_count;
    }
    if (releases.length < 100) break;
  }
  return total;
}

export default {
  async fetch() {
    try {
      const total = await countInstallers();
      // Vercel's CDN keeps the answer for an hour, well inside GitHub's anonymous rate limit.
      return Response.json(
        { schemaVersion: 1, label: "downloads", message: total.toLocaleString("en-US"), color: "7c5cc4" },
        { headers: { "Cache-Control": "s-maxage=3600, stale-while-revalidate=86400" } },
      );
    } catch {
      return Response.json(
        { schemaVersion: 1, label: "downloads", message: "unavailable", color: "lightgrey" },
        { headers: { "Cache-Control": "s-maxage=300" } },
      );
    }
  },
};
