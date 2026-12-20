# Download and country stats

Two places count Whitey downloads. Neither identifies a person.

## Website: downloads and countries (Vercel Web Analytics)

Every download button on https://whitey-app.vercel.app opens `/get/windows`, `/get/android` or `/get/android-32`, which records one page view and then starts the GitHub download (decision D78).

1. Open the Vercel dashboard, project **whitey**, then **Analytics**.
2. In **Pages**, the `/get/windows`, `/get/android` and `/get/android-32` rows are website downloads. `/` is visits to the site.
3. Click a `/get/...` row to filter by it, then read **Countries** for where those downloads came from. **Devices**, **Operating systems** and **Referrers** work the same way.

The Hobby plan shows the last 31 days only. Write the monthly numbers down if you want a longer history. Visitors with ad blockers are not counted, but their downloads still work.

Downloads made directly on GitHub, without the website, have no country.

## GitHub: totals per release file

```sh
node scripts/download-stats.mjs             # totals by platform
node scripts/download-stats.mjs --releases  # one row per release
```

- **Windows installer / Android APK**: every download of that file, including in-app updates and Josh's own testing. A steady handful per release is mostly updates and automated scanners.
- **Update checks (latest.json)**: each time an installed app looked for a new version. Rising numbers suggest more people keep Whitey installed.
- GitHub keeps no dates or countries. Compare two runs to see change over time.

## README badge

The README's **downloads** badge reads `https://whitey-app.vercel.app/api/downloads` (`website/api/downloads.mjs`), which adds up the Windows and Android installer downloads of every published release. It leaves out update checks, signatures and checksums, but still includes in-app updates. Vercel caches the answer for an hour. If GitHub doesn't answer, the badge says "unavailable" for five minutes.
