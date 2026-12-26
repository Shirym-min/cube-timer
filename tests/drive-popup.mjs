import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const browser = await chromium.launch({
  channel: "chrome",
  ignoreDefaultArgs: ["--disable-popup-blocking"],
});
try {
  for (const action of ["ログイン", "今すぐ同期", "同期"]) {
    const page = await browser.newPage({ serviceWorkers: "block" });
    page.setDefaultTimeout(7000);
    if (action !== "ログイン") {
      await page.addInitScript(() => {
        localStorage.setItem("split-drive-account", JSON.stringify({ id: "test", email: "" }));
      });
    }
    const ready = Promise.withResolvers();
    await page.route("https://accounts.google.com/gsi/client", async route => {
      await ready.promise;
      await route.fulfill({
        contentType: "application/javascript",
        body: `window.google = { accounts: { oauth2: {
          initTokenClient: () => ({
            requestAccessToken() {
              window.open("about:blank", "_blank", "popup");
            }
          })
        } } };`,
      });
    });
    await page.goto(process.env.TEST_URL ?? "http://127.0.0.1:5173", {waitUntil:"domcontentloaded"});
    const button = name => page.getByRole("button", {name, exact:true});
    if (action !== "同期") {
      await button(action === "ログイン" ? "ログイン" : "アカウント").click();
      if (await button("Google Drive").count()) await button("Google Drive").click();
    }
    const pending = button(action === "同期" ? "同期" : "準備中…");
    await pending.waitFor();
    assert(await pending.isDisabled());
    ready.resolve();
    const popup = page.waitForEvent("popup");
    await button(action === "ログイン" ? "Google でログイン" : action).click();
    await (await popup).close();
    console.log(action, "OK");
    await page.context().close();
  }
} finally {
  await browser.close();
}
