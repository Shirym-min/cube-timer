import assert from "node:assert/strict";

// A check after the transition misses scrollbars that flash for only one frame.
export async function stopAndCheckScrollbars(page) {
  await page.evaluate(() => {
    window.stopOverflow = new Promise(resolve => {
      const start = performance.now();
      function sample(now) {
        for (const el of document.querySelectorAll(".timer-workspace, .timer-stage")) {
          const style = getComputedStyle(el);
          if ((style.overflowX === "auto" && el.scrollWidth > el.clientWidth) ||
              (style.overflowY === "auto" && el.scrollHeight > el.clientHeight)) {
            resolve(el.className);
            return;
          }
        }
        if (now - start < 450) requestAnimationFrame(sample);
        else resolve(null);
      }
      requestAnimationFrame(sample);
    });
  });
  await page.keyboard.press("4");
  await page.locator(".timer-stage.stopped").waitFor();
  assert.equal(await page.evaluate(() => window.stopOverflow), null);
}
