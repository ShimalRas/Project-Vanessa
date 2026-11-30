// Diagnostic only: installed Edge, local production preview, no backend/model calls.
const { chromium } = require("../desktop/node_modules/playwright");
const { mkdirSync, writeFileSync } = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const root = path.resolve(__dirname, "..");
const origin = process.argv[2] || "http://127.0.0.1:1420";
const url = new URL(origin);
assert.equal(url.protocol, "http:");
assert.equal(url.hostname, "127.0.0.1");
assert.ok(["1420", "1421"].includes(url.port));
(async () => {
  const browser = await chromium.launch({
    channel: "msedge",
    headless: false,
    chromiumSandbox: true,
  });
  try {
    const context = await browser.newContext({
      viewport: null,
      reducedMotion: "no-preference",
    });
    const requests = [];
    context.on("request", (request) => requests.push(new URL(request.url())));
    const page = await context.newPage();
    await page.goto(origin);
    const created = context.waitForEvent("page");
    await page
      .getByRole("button", { name: "Open floating Vanessa", exact: true })
      .click();
    const pip = await created;
    await pip.getByLabel("Floating Vanessa").waitFor();
    await pip.locator(".bc-character img").evaluate((e) => e.decode());
    const cdp = await context.newCDPSession(pip);
    await cdp.send("Performance.enable");
    const before = (await cdp.send("Performance.getMetrics")).metrics;
    await page.waitForTimeout(10000);
    assert.equal(
      pip.isClosed(),
      false,
      "PiP unexpectedly closed during idle observation",
    );
    const after = (await cdp.send("Performance.getMetrics")).metrics;
    const metric = (items, name) =>
      items.find((item) => item.name === name)?.value || 0;
    const dimensions = await pip.evaluate(() => ({
      width: innerWidth,
      height: innerHeight,
    }));
    assert.equal(
      requests.some(
        (u) =>
          u.port === "8765" || u.port === "11434" || u.hostname !== "127.0.0.1",
      ),
      false,
      "Visual-only observation must not call backend, model, or external hosts",
    );
    const report = {
      browser: browser.version(),
      measured_utc: new Date().toISOString(),
      scope:
        "Chromium Performance counters obtained from the real PiP target; shared renderer contexts may include the opener. Excludes model and total system/GPU measurements.",
      interval_seconds:
        metric(after, "Timestamp") - metric(before, "Timestamp"),
      js_heap_used_before_bytes: metric(before, "JSHeapUsedSize"),
      js_heap_used_after_bytes: metric(after, "JSHeapUsedSize"),
      task_seconds_delta:
        metric(after, "TaskDuration") - metric(before, "TaskDuration"),
      nodes_before: metric(before, "Nodes"),
      nodes_after: metric(after, "Nodes"),
      dimensions,
      inference_requests: 0,
      external_requests: 0,
      raw_before: before,
      raw_after: after,
      limitation:
        "Short idle sample, not a long-term memory-leak or whole-system benchmark.",
    };
    const output = path.join(root, ".tmp/v06-browser-performance.json");
    mkdirSync(path.dirname(output), { recursive: true });
    writeFileSync(output, JSON.stringify(report, null, 2));
    console.log(
      JSON.stringify(
        { ...report, raw_before: undefined, raw_after: undefined },
        null,
        2,
      ),
    );
    await pip.close();
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
