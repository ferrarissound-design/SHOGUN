import { readFileSync } from "node:fs";
import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
const browser = await (process.env.WEBKIT ? webkit : chromium).launch(
  process.env.WEBKIT
    ? {}
    : {
        executablePath: process.env.CHROME || "/usr/bin/chromium",
        args: ["--no-sandbox"],
      },
);
const url = process.env.URL || "http://localhost:3000/";
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => {
  if (m.type() === "error") console.error(m.text().slice(0, 120));
});
page.setDefaultTimeout(8000);
const click = (id) => page.click("#" + id);
const move = async (a, b) => {
  for (const t of [a, b]) await page.click('[data-s="' + t + '"]');
};
const text = (id) => page.locator("#" + id).innerText();
const wait = (id, word) =>
  page.waitForFunction(
    ([id, w]) => document.getElementById(id)?.innerText.includes(w),
    [id, word],
  );
async function open() {
  await page.goto(url);
  await page.waitForTimeout(1400);
  await wait("pv", "☗");
  console.log("engine", await text("details"), await text("stats"));
}
try {
  await page.addInitScript(() => {
    window.Worker = class extends Worker {
      postMessage(request) {
        if (request.engine === "yane" && window.failOnce) {
          window.failOnce = false;
          queueMicrotask(() =>
            this.dispatchEvent(
              new MessageEvent("message", { data: { failure: true } }),
            ),
          );
          return;
        }
        if (["study", "continued"].includes(request.engine))
          (window.weightsByEngine ??= {})[request.engine] =
            request.model.weights;
        super.postMessage(request);
      }
    };
  });
  await open();
  assert.equal(await page.locator("#board button").count(), 81);
  assert.equal(await page.locator("#board .piece").count(), 40);
  if (!process.env.WEBKIT) assert.equal(await text("details"), "やねうら王");
  await click("hint");
  await page.waitForSelector(".suggestion");
  await move("7g", "7f");
  await wait("count", "2 手");
  await click("undo");
  assert.equal(await text("count"), "0 手");
  await click("newGame");
  await page.selectOption("#white", "human");
  await click("start");
  await move("7g", "7f");
  await move("3c", "3d");
  await move("8h", "2b");
  await click("promote");
  assert.equal(await page.locator("#south .hand button").count(), 1);
  await move("3a", "2b");
  await page.click("#south .hand button");
  await page.click('[data-s="8h"]');
  await wait("count", "5 手");
  await click("save");
  await click("local");
  await click("load");
  await click("saved");
  await click("first");
  await click("replay");
  await page.waitForTimeout(1400);
  await click("replay");
  await click("last");
  await click("research");
  await click("analyze");
  await wait("analyze", "全手解析");
  await click("close");
  await click("growth");
  await wait("study", "教師あり学習");
  await page.click('[data-game="0-0"]');
  await click("last");
  await click("newGame");
  await page.selectOption("#black", "yane");
  await page.selectOption("#white", "human");
  await page.selectOption("#level", "21");
  await page.selectOption("#ms", "60000");
  await click("start");
  await wait("pv", "☗");
  await click("resign");
  await wait("resign", "再開");
  assert.equal(await text("count"), "0 手");
  await click("newGame");
  await page.selectOption("#level", "10");
  await page.selectOption("#ms", "500");
  await page.selectOption("#black", "study");
  await page.selectOption("#white", "yane");
  await page.evaluate(() => {
    window.failOnce = true;
  });
  await click("start");
  await wait("engineError", "やねうら王");
  assert.equal(await text("count"), "1 手");
  assert.match(await text("north"), /やねうら王/);
  await click("retry");
  await wait("count", "2 手");
  await click("resign");
  await wait("resign", "再開");
  const game = await page.evaluate(() =>
    JSON.parse(localStorage["shogun-current"]),
  );
  assert.deepEqual(game.movePlayers.slice(0, 2), ["study", "yane"]);
  assert.equal(game.config.white, "yane");
  await click("newGame");
  await page.selectOption("#black", "continued");
  await page.selectOption("#white", "study");
  await click("start");
  await wait("count", "2 手");
  await click("resign");
  await wait("resign", "再開");
  const weights = await page.evaluate(() => window.weightsByEngine);
  for (const [engine, file] of [
    ["study", "research"],
    ["continued", "continued"],
  ])
    assert.deepEqual(
      weights[engine],
      JSON.parse(readFileSync("results/" + file + ".json")).weights,
    );
  assert.deepEqual(
    await page.evaluate(() =>
      JSON.parse(localStorage["shogun-current"]).movePlayers.slice(0, 2),
    ),
    ["continued", "study"],
  );
  for (const width of [320, 390, 768, 912, 1366]) {
    await page.setViewportSize({ width, height: 844 });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "overflow " + width,
    );
  }
  const context = await browser.newContext({
    serviceWorkers: "block",
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  });
  const mobile = await context.newPage();
  mobile.on("console", (m) => console.log("mobile", m.text().slice(0, 180)));
  await mobile.addInitScript(() => {
    Object.defineProperty(window, "SharedArrayBuffer", { value: undefined });
  });
  await mobile.goto(url);
  await mobile.waitForFunction(
    () => document.querySelector("#pv").innerText.includes("☗"),
    null,
    { timeout: 10000 },
  );
  assert.equal(await mobile.innerText("#details"), "Z Shogi");
  await mobile.tap('[data-s="7g"]');
  await mobile.tap('[data-s="7f"]');
  await mobile.waitForFunction(
    () => document.querySelector("#count").innerText === "2 手",
    null,
    { timeout: 8000 },
  );
  for (const [width, hand, count] of [
    [375, "5Pn", 1],
    [320, "RBG2S2N2L12Prb3g2s2n2l6p", 7],
    [390, "RBG2S2N2L12Prb3g2s2n2l6p", 7],
  ]) {
    await mobile.setViewportSize({ width, height: 844 });
    await mobile.evaluate(
      (hand) =>
        localStorage.setItem(
          "shogun-saved",
          JSON.stringify({
            start: "4k4/9/9/9/9/9/9/9/4K4 b " + hand + " 1",
            moves: [],
            config: { black: "continued", white: "yane", level: 21, ms: 1000 },
          }),
        ),
      hand,
    );
    await mobile.tap("#load");
    await mobile.tap("#saved");
    for (const id of ["north", "south"]) {
      const pieces = mobile.locator("#" + id + " .hand .piece");
      assert.equal(await pieces.count(), count);
      assert(
        await pieces.evaluateAll((nodes) =>
          nodes.every((node) => {
            const box = node.getBoundingClientRect();
            return box.width >= 26 && box.left >= 0 && box.right <= innerWidth;
          }),
        ),
      );
    }
    if (count === 1) {
      assert.equal(await mobile.innerText("#north .hand strong"), "桂");
      assert.equal(await mobile.innerText("#south .hand strong"), "歩");
      assert.equal(await mobile.innerText("#south .hand b"), "5");
    }
  }
  assert.deepEqual(errors, []);
  console.log("Browser checks passed");
} finally {
  console.log(errors, await text("count"), await text("details"));
  await browser.close();
}
