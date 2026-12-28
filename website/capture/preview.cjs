const { version } = require("../../package.json");
const api = "https://api.github.com/repos/JoshuaSayo/whitey/releases/";
const root = "https://github.com/JoshuaSayo/whitey/releases/download/";

function release(tag, scenario) {
  const files = ["x64-setup.exe", "android.apk", "android-32bit.apk", "x86_64.flatpak"];
  const assets = files.map(suffix => {
    const name = "Whitey_" + tag.slice(1) + "_" + suffix;
    const linux = name.endsWith(".flatpak");
    const file = {
      name, size: 8356984, browser_download_url: root + tag + "/" + name,
      digest: "sha256:" + (linux ? "b" : name.endsWith("-32bit.apk") ? "c" : "a").repeat(64),
    };
    if (linux && scenario === "different") file.browser_download_url += ".other";
    if (linux && scenario === "empty") file.size = 0;
    if (linux && scenario === "missing hash") delete file.digest;
    if (scenario === "foreign") file.browser_download_url = "https://example.org/" + name;
    return file;
  });
  return { tag_name: tag, draft: scenario === "draft", prerelease: scenario === "preview", assets };
}

module.exports = async function mockDownloads(page, tag = "v" + version, scenario = "published") {
  await page.route(api + "**", route => {
    const url = route.request().url();
    if (!tag || scenario === "offline") return route.abort();
    if (url === api + "latest") return route.fulfill({ json: release(tag, scenario) });
    return route.abort();
  });
};
