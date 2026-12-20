const { version } = require("../../package.json");

// Keep the two release streams independent, as they are in production.
module.exports = async function mockPreview(page, scenario = "published") {
  const tag = "v" + version;
  const name = "Whitey_" + version + "_x86_64.flatpak";
  await page.route("https://api.github.com/repos/JoshuaSayo/whitey/releases/tags/**", route => {
    if (scenario === "offline") return route.abort();
    const url = "https://github.com/JoshuaSayo/whitey/releases/download/" + tag + "/" + name;
    return route.fulfill({ json: {
      tag_name: tag, prerelease: true, draft: scenario === "draft",
      assets: [{ name, size: 15100000, digest: "sha256:" + "b".repeat(64),
        browser_download_url: scenario === "different" ? url + ".other" : url }],
    } });
  });
};
