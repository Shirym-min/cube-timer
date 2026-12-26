import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({ serviceWorkers: "block" });
  page.setDefaultTimeout(8000);
  const base = process.env.TEST_URL ?? "http://127.0.0.1:5173";
  const button = name => page.getByRole("button", { name, exact: true });
  let scenario = "login", checks = 0, uploads = 0;
  await page.route("https://accounts.google.com/gsi/client", route => route.fulfill({
    contentType: "application/javascript",
    body: `window.google = { accounts: { oauth2: {
      initTokenClient: config => ({
        requestAccessToken: () => config.error_callback({ type: "popup_failed_to_open" })
      })
    } } };`,
  }));
  page.on("dialog", dialog => dialog.accept());
  await page.route("https://accounts.google.com/o/oauth2/v2/auth**", route => {
    const query = new URL(route.request().url()).searchParams;
    assert.equal(query.get("redirect_uri"), base + "/?drive_callback=1");
    assert(query.get("state"));
    const fragment = new URLSearchParams({
      state: scenario === "invalid" ? "wrong" : query.get("state"),
      access_token: "test-grant", scope: query.get("scope"), expires_in: "3600",
    });
    const redirect = query.get("redirect_uri") + "#" + fragment;
    return route.fulfill({ contentType: "text/html", body: `<script>location.replace(${JSON.stringify(redirect)})</script>` });
  });
  await page.route("https://www.googleapis.com/**", route => {
    assert.equal(route.request().headers().authorization, "Bearer test-grant");
    if (route.request().url().includes("/about?")) {
      checks++;
      return route.fulfill({ json: { user: {
        permissionId: scenario === "different" ? "other" : "test", emailAddress: "test@example.org",
      } } });
    }
    if (route.request().method() === "POST") uploads++;
    return route.fulfill({ json: { files: [] } });
  });
  const url = base + "/?page=stats";
  await page.goto(url);
  await button("ログイン").click();
  if (await button("Google Drive").count()) await button("Google Drive").click();
  await button("Google でログイン").click();
  await page.getByText("test@example.org").waitFor();
  assert.equal(page.url(), url);
  assert.equal(uploads, 0);
  for (scenario of ["invalid", "different", "sync"]) {
    await page.goto(url);
    await button("同期").click();
    const message = {
      invalid: "Google の認証を確認できませんでした。",
      different: "同期に使っている Google アカウントを選んでください。",
      sync: "同期済み",
    }[scenario];
    await page.getByText(message).first().waitFor();
    assert.equal(page.url(), scenario === "invalid" ? base + "/" : url);
    assert.equal(checks, { invalid: 1, different: 2, sync: 3 }[scenario]);
    assert.equal(uploads, scenario === "sync" ? 1 : 0);
    assert(!await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]).includes("test-grant")));
    console.log(scenario, "OK");
  }
} finally {
  await browser.close();
}
