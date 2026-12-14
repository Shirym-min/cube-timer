import { stopAndCheckScrollbars } from "./timer-stop.mjs";
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const browser = await chromium.launch({ channel: "chrome", args: ["--no-proxy-server"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  page.setDefaultTimeout(8000);
  await page.goto(process.env.TEST_URL ?? "http://127.0.0.1:4173");
  const button = name => page.getByRole("button", { name, exact: true });
  const stats = page.locator(".quick-stats");
  await stats.waitFor();
  assert.deepEqual(await stats.locator("span").allTextContents(), ["ベスト", "mo3", "ao5", "ao12", "ao50", "ao100"]);
  const sessionId = await page.locator(".session-toolbar select").inputValue();
  const operations = Array.from({ length: 100 }, (_, i) => {
    const id = crypto.randomUUID();
    return {
      id: crypto.randomUUID(), entityId: id, kind: "solve", stamp: i + 1,
      value: { id, sessionId, event: "333", ms: 60000 + i * 1000, penalty: "OK",
        scramble: "R U", createdAt: i + 1, comment: "", splits: [] },
    };
  });
  await button("設定").click();
  await page.locator('input[type="file"]').setInputFiles({
    name: "test.json", mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ format: "split-v1", operations })),
  });
  await page.getByText("記録を取り込みました。").waitFor();
  await button("閉じる").click();
  assert.deepEqual((await stats.locator("strong").allTextContents()).slice(-2), ["2:14.500", "1:49.500"]);
  for (const width of [1440, 1024, 768, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const panel = width > 760 ? stats : page.locator(".mobile-quick-stats");
    await panel.waitFor();
    assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth), String(width));
    assert.ok((await panel.innerText()).includes("1:49.500"));
  }
  const save = async () => {
    await button("設定を保存").click();
    await page.getByText("設定を保存しました。").waitFor();
    await button("閉じる").click();
    await page.locator("dialog").waitFor({ state: "detached" });
  };
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, ...touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  async function drag(name, dx, dy) {
    const b = await button(name).boundingBox();
    if (page.viewportSize().width === 390) {
      const x = b.x + b.width / 2, y = b.y + b.height / 2;
      await touch("touchStart", { x, y });
      await touch("touchMove", { x: x + dx, y: y + dy });
      await touch("touchEnd");
      return;
    }
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2 + dx, b.y + b.height / 2 + dy, { steps: 5 });
    await page.mouse.up();
  }
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await button("タイマー設定").click();
    await page.getByLabel("開始までの長押し").selectOption("100");
    await page.getByLabel("計測中の表示").selectOption("tenths");
    await button("表示").click();
    await page.getByLabel("数字の大きさ").selectOption("large");
    await page.getByLabel("書体").selectOption("mono");
    await page.getByLabel("小数部分").selectOption("equal");
    await button("配置").click();
    await page.waitForTimeout(300);
    const board = page.locator(".layout-board");
    await board.scrollIntoViewIfNeeded();
    const clock = board.getByRole("button", { name: "タイマー", exact: true });
    const before = await clock.boundingBox();
    await drag("タイマーのサイズ変更", -40, -25);
    await drag("タイマー", 18, 12);
    const after = await clock.boundingBox();
    assert.ok(after.width < before.width && after.x > before.x);
    if (process.env.TIMER_SCREENSHOTS) await page.screenshot({ path: `/tmp/editor-${width}.png` });
    await save();
    await page.reload();
    await page.locator(".timer-layout[data-custom] .scramble-sequence").waitFor();
    await page.locator(".diagram twisty-player").waitFor();
    await page.waitForTimeout(600);
    if (process.env.TIMER_SCREENSHOTS) await page.screenshot({ path: `/tmp/layout-${width}.png` });
    const stage = await page.locator(".timer-stage").boundingBox();
    assert.ok(stage.x > (await page.locator(".timer-layout").boundingBox()).x + 10);
    assert.ok(stage.width < width * .95 && stage.height > 100);
    await page.keyboard.down("Space");
    await page.locator(".timer-stage.ready").waitFor();
    await page.keyboard.up("Space");
    await page.waitForTimeout(400);
    assert.match(await page.locator(".timer-digits").textContent(), /^0\.\d$/);
    await stopAndCheckScrollbars(page);
    assert.equal(new URL(page.url()).searchParams.has("page"), false);
    assert.match(await page.locator(".timer-digits").textContent(), /^0\.\d{3}$/);
    if (width === 390) {
      for (const key of ["Enter", "Escape", "Shift", "Control", "Alt", "Meta", "a", "Tab"]) {
        await page.locator('.timer-touch[aria-disabled="false"]').waitFor();
        await page.keyboard.down("Space");
        await page.locator(".timer-stage.ready").waitFor();
        await page.keyboard.up("Space");
        await page.locator(".timer-stage.running").waitFor();
        await page.keyboard.press(key);
        await page.locator(".timer-stage.stopped").waitFor();
      }
    }
  }
  await page.goto(new URL("?page=algorithm-timer", page.url()).href);
  await button("タイマー設定").click();
  assert.equal(await page.getByLabel("開始までの長押し").inputValue(), "100");
  assert.equal(await button("配置").count(), 0);
  await page.getByLabel("開始までの長押し").selectOption("200");
  await save();
  await page.goto(new URL("?page=timer", page.url()).href);
  await button("タイマー設定").click();
  assert.equal(await page.getByLabel("開始までの長押し").inputValue(), "200");
  await button("初期値に戻す").click();
  await save();
  assert.equal(await page.locator(".timer-layout[data-custom]").count(), 0);
} finally {
  await browser.close();
}
