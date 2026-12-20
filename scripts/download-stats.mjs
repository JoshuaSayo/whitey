// Prints how many times Whitey's release files were downloaded from GitHub.
// GitHub only keeps a running total per file: no countries and no dates.
// Countries come from the website's Vercel Web Analytics (see docs/DOWNLOAD_STATS.md).
// Usage: node scripts/download-stats.mjs [--releases]   (set GITHUB_TOKEN to raise the rate limit)
const repo = "JoshuaSayo/whitey";
const headers = { Accept: "application/vnd.github+json", "User-Agent": "whitey-download-stats" };
if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

const releases = [];
for (let page = 1; ; page++) {
  const res = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=100&page=${page}`, { headers });
  if (!res.ok) throw new Error(`GitHub answered ${res.status} ${res.statusText}`);
  const batch = await res.json();
  releases.push(...batch);
  if (batch.length < 100) break;
}

const kinds = [
  ["Windows installer", /x64-setup\.exe$/i],
  ["Android APK (64-bit)", /android\.apk$/i],
  ["Android APK (32-bit)", /android-32bit\.apk$/i],
  ["Update checks (latest.json)", /^latest\.json$/i],
];
const kindOf = (name) => kinds.find(([, re]) => re.test(name))?.[0];

const totals = Object.fromEntries(kinds.map(([k]) => [k, 0]));
const rows = [];
for (const release of releases.filter((r) => !r.draft)) {
  const row = { tag: release.tag_name, date: (release.published_at ?? "").slice(0, 10) };
  for (const asset of release.assets) {
    const kind = kindOf(asset.name);
    if (!kind) continue;
    totals[kind] += asset.download_count;
    row[kind] = (row[kind] ?? 0) + asset.download_count;
  }
  rows.push(row);
}

const installers = totals["Windows installer"] + totals["Android APK (64-bit)"] + totals["Android APK (32-bit)"];
console.log(`Whitey downloads from GitHub, ${releases.length} releases, as of ${new Date().toISOString().slice(0, 16)}Z\n`);
for (const [kind] of kinds) console.log(`${kind.padEnd(30)}${String(totals[kind]).padStart(7)}`);
console.log(`${"All installers".padEnd(30)}${String(installers).padStart(7)}`);
console.log(
  "\nInstaller counts include in-app updates, which download the same files." +
    "\nUpdate checks count every time an installed app asked for the newest version.",
);

if (process.argv.includes("--releases")) {
  console.log("\nRelease    Published    Windows  Android  Android-32  Update checks");
  for (const r of rows) {
    const n = (k) => String(r[k] ?? 0).padStart(k === "Update checks (latest.json)" ? 13 : 7);
    console.log(
      `${r.tag.padEnd(11)}${r.date.padEnd(11)}${n("Windows installer")}  ${n("Android APK (64-bit)")}  ` +
        `${String(r["Android APK (32-bit)"] ?? 0).padStart(10)}  ${n("Update checks (latest.json)")}`,
    );
  }
}
