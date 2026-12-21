// Use the real preference in the installed WebView. The app owns all registry writes.
const { chromium, expect } = require("@playwright/test");
const assert = require("node:assert/strict");

async function run() {
  const [, , port, action] = process.argv;
  assert(process.platform === "win32" && process.env.GITHUB_ACTIONS === "true" &&
    process.env.RUNNER_ENVIRONMENT === "github-hosted", "Disposable Windows runners only");
  assert(/^\d{4,5}$/.test(port) && ["enable", "cycle"].includes(action));

  const browser = await chromium.connectOverCDP("http://127.0.0.1:" + port, { timeout: 15000 });
  try {
    const [page] = browser.contexts()[0].pages();
    await page.waitForURL(/^https?:\/\/tauri\.localhost\//, { timeout: 15000 });
    await page.getByRole("button", { name: "Menu", exact: true }).click();
    await page.locator(".main-menu").getByText("Workspace", { exact: true }).click();
    await page.locator(".popover").getByText("Preferences").click();
    const toggle = page.getByRole("switch", { name: "Open Whitey when Windows starts" });
    await expect(toggle).toHaveAttribute("aria-checked", String(action === "cycle"));
    if (action === "cycle") {
      await toggle.click();
      await expect(page.locator(".toast-msg").last()).toContainText("won't open by itself");
      await expect(toggle).toHaveAttribute("aria-checked", "false");
    }
    await toggle.click();
    await expect(page.locator(".toast-msg").last()).toContainText("will open by itself");
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await page.getByRole("button", { name: "Close preferences" }).click();
    console.log("PASS Windows startup preference " + action);
  } finally {
    await browser.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
