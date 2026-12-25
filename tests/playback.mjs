import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

const html = await readFile(new URL("../index.html", import.meta.url));
const sw = await readFile(new URL("../sw.js", import.meta.url));
const server = createServer((req, res) => {
  const path = new URL(req.url, "http://127.0.0.1:4174").pathname;
  if (path === "/sw.js") {
    res.writeHead(200, { "content-type": "text/javascript; charset=utf-8", "service-worker-allowed": "/" });
    res.end(sw);
    return;
  }
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end(html);
});
await new Promise(resolve => server.listen(4174, "127.0.0.1", resolve));

let browser;
try {
  browser = await chromium.launch({ headless: true, args: ["--enable-webrtc"] });
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", msg => { if (msg.type() === "error") errors.push(msg.text()); });

  await page.goto("http://127.0.0.1:4174", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => {
    const start = document.querySelector("#start");
    return start && !start.disabled;
  }, null, { timeout: 45000 });

  assert.equal(await page.evaluate(() => !!navigator.serviceWorker.controller || !!navigator.serviceWorker.getRegistration), true);
  await page.locator("#start").click();

  await page.waitForFunction(() => {
    const video = document.querySelector("#v");
    return video && video.readyState >= 1 && Number.isFinite(video.duration) && video.duration > 0;
  }, null, { timeout: 180000 });

  const before = await page.evaluate(() => ({
    duration: document.querySelector("#v").duration,
    file: document.querySelector("#filename").textContent,
    peers: document.querySelector("#peers").textContent,
    received: document.querySelector("#received").textContent
  }));
  await page.locator("#play").click();
  await page.waitForFunction(() => {
    const video = document.querySelector("#v");
    return video && !video.paused && video.currentTime > 1;
  }, null, { timeout: 25000 });

  const after = await page.evaluate(() => ({
    currentTime: document.querySelector("#v").currentTime,
    readyState: document.querySelector("#v").readyState,
    received: document.querySelector("#received").textContent,
    peers: document.querySelector("#peers").textContent
  }));
  assert.deepEqual(errors, [], "browser should not report uncaught errors");
  console.log("PLAYBACK PASS", JSON.stringify({ before, after }));
} catch (error) {
  if (browser) {
    const pages = browser.contexts().flatMap(c => c.pages());
    for (const page of pages) {
      try {
        console.error("DIAGNOSTICS", await page.evaluate(() => ({
          status: document.querySelector("#status")?.textContent,
          detail: document.querySelector("#detail")?.textContent,
          phase: document.querySelector("#phase")?.textContent,
          file: document.querySelector("#filename")?.textContent,
          peers: document.querySelector("#peers")?.textContent,
          received: document.querySelector("#received")?.textContent,
          video: (() => { const v=document.querySelector("#v"); return v ? {readyState:v.readyState, networkState:v.networkState, currentTime:v.currentTime, error:v.error?.code} : null; })()
        })));
      } catch {}
    }
  }
  throw error;
} finally {
  if (browser) await browser.close();
  await new Promise(resolve => server.close(resolve));
}
