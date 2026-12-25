import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

const html = await readFile(new URL("../index.html", import.meta.url));
const sw = await readFile(new URL("../sw.js", import.meta.url));
const server = createServer((req, res) => {
  const path = new URL(req.url, "http://127.0.0.1:4173").pathname;
  if (path === "/sw.js") {
    res.writeHead(200, { "content-type": "text/javascript; charset=utf-8", "service-worker-allowed": "/" });
    res.end(sw);
    return;
  }
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end(html);
});
await new Promise(resolve => server.listen(4173, "127.0.0.1", resolve));

let browser;
try {
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const pageErrors = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  await page.goto("http://127.0.0.1:4173", { waitUntil: "domcontentloaded" });
  await page.locator("#source").waitFor();
  await page.waitForFunction(() => document.querySelector("#start") && !document.querySelector("#start").disabled, null, { timeout: 45000 });
  assert.match(await page.locator("body").innerText(), /المشاهدة عبر شبكة الأقران/);
  assert.ok((await page.locator("#source").inputValue()).includes("Sintel"), "Sintel magnet must be the default source");
  for (const id of ["v", "play", "seek", "start", "stop", "peers", "down", "up", "received", "lib", "rtc", "phase", "filename"]) {
    assert.equal(await page.locator("#" + id).count(), 1, `missing #${id}`);
  }
  assert.equal(await page.locator("#start").isEnabled(), true, "start control should be available after module init or failure handling");
  assert.deepEqual(pageErrors, [], "browser runtime should not throw uncaught page errors");
  console.log("PASS: player page renders, Sintel source is configured, and expected controls exist.");
} finally {
  if (browser) await browser.close();
  await new Promise(resolve => server.close(resolve));
}
