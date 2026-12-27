import { expect, test } from "@playwright/test";

test("startup trouble is announced and filenames are shown as plain text", async ({ page }) => {
  // Stop at the point the browser harness receives the new app.
  await page.addInitScript(() => {
    Object.defineProperty(window, "whitey", {
      set() { throw new Error("Could not open Project <draft> & notes"); },
    });
  });
  await page.goto("/");
  await expect(page.getByRole("alert")).toContainText("Could not open Project <draft> & notes", { timeout: 4000 });
});
