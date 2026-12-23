// Films the published site: real screenshots from Chrome, plus where the pointer goes.
import puppeteer from "puppeteer-core";
import { mkdirSync, writeFileSync } from "node:fs";
const URL_ = "https://charttransfer.vercel.app/";
mkdirSync("out", { recursive: true });
const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox", "--hide-scrollbars"], headless: true });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 2.25 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let count = 0; const beats = []; let beat;
const start = (name) => { beat = { name, steps: [] }; beats.push(beat); };
const shot = async () => { const file = `f${String(count++).padStart(4, "0")}.jpg`; await page.screenshot({ path: `out/${file}`, type: "jpeg", quality: 92 }); return file; };
const last = () => beat.steps[beat.steps.length - 1];
const hold = async () => { beat.steps.push({ frame: await shot(), scroll: await page.evaluate(() => scrollY) }); };
const at = (selector, pattern) => page.evaluate((s, p) => {
  const node = [...document.querySelectorAll(s)].filter((n) => new RegExp(p).test((n.innerText || "").trim()) && !n.disabled && n.getClientRects().length).pop();
  if (!node) return null; const r = node.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, inView: r.top >= 0 && r.bottom <= innerHeight };
}, selector, pattern ?? "");
const click = async (selector, pattern) => { const p = await at(selector, pattern); if (!p) throw new Error(`Nothing to click: ${selector} ${pattern}`); console.log("click", beat.name, pattern, JSON.stringify(p)); last().click = { x: p.x, y: p.y }; await page.mouse.click(p.x, p.y); };
const point = async (selector, pattern) => { const p = await at(selector, pattern); console.log("point", beat.name, JSON.stringify(p)); if (p) last().point = { x: p.x, y: p.y }; };
const scrollTo = async (to) => { const from = await page.evaluate(() => scrollY); const n = 30; for (let i = 1; i <= n; i += 1) { const t = i / n; const e = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2; await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), from + (to - from) * e); beat.steps.push({ frame: await shot(), glide: true }); } };
const chatTo = (pattern) => page.evaluate((p) => { const box = document.querySelector("#ns-msgs"); const n = [...box.children].filter((c) => new RegExp(p).test(c.innerText || "")).pop(); if (n) box.scrollTop += n.getBoundingClientRect().top - box.getBoundingClientRect().top - 10; }, pattern);
const chatEnd = () => page.evaluate(() => { const b = document.querySelector("#ns-msgs"); b.scrollTop = b.scrollHeight; });
const text = async () => console.log("  chat:", JSON.stringify(await page.evaluate(() => document.querySelector("#ns-msgs").innerText.slice(-240))));
const open = async () => { await page.goto(URL_, { waitUntil: "load" }); await page.waitForFunction(() => /connected/.test(document.querySelector("#assistant-status").textContent), { timeout: 30000 }); await page.evaluate(() => document.fonts.ready); await wait(1500); };
const mark = async (selector, pattern) => { const r = await page.evaluate((s, p) => { const n = [...document.querySelectorAll(s)].filter((x) => new RegExp(p).test((x.innerText || "").trim()) && x.getClientRects().length).pop(); if (!n) return null; const b = n.getBoundingClientRect(); return [b.x, b.y, b.width, b.height]; }, selector, pattern ?? ""); console.log("mark", beat.name, selector, JSON.stringify(r)); if (r) (last().marks ??= []).push(r); };
const chatBy = (dy) => page.evaluate((d) => { document.querySelector("#ns-msgs").scrollTop += d; }, dy);
const blur = () => page.evaluate(() => document.activeElement?.blur());
try {
  await open();
  start("open"); await hold(); await mark(".says", "Completed"); await mark(".gap", "Nobody");
  start("intro"); await hold(); await scrollTo(205); await hold(); await mark(".grid .group", "Claims");
  start("ask"); await hold(); await click("#tries button", "^Ask the old"); await wait(3500); await chatEnd(); await wait(200); await hold(); await mark(".ns-consent", ""); await click(".ns-consent-actions button", "^Allow");
  await wait(8000); start("tested"); await blur(); await chatTo("Harborstone says"); await wait(200); await hold(); await chatTo("Breaks with no error"); await chatBy(170); await wait(200); await hold(); await text();
  start("fix"); await chatEnd(); await wait(200); await hold(); await click(".ns-w-choice", "smallest fix"); await wait(5000); await blur(); await chatTo("54 setups"); await wait(200); await hold(); await text();
  start("apply"); await chatEnd(); await wait(200); await hold(); await click(".ns-w-choice", "Apply these"); await wait(7000); await blur(); await chatTo("Changed and tested"); await wait(200); await hold(); await mark(".truth", "79 of 84"); await mark(".says", "Completed");
  start("doubt"); await hold(); await click("#tries button", "^Argue"); await wait(7000); await blur(); await chatEnd(); await wait(200); await hold();
  start("review"); await hold(); await click("#tries button", "^Send for review"); await wait(3500); await hold(); await click("dialog[open] button", "Send for review"); await wait(4000); await blur(); await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" })); await wait(200); await hold(); await click(".roles button", "Reviewer"); await wait(1500); await hold(); await click("#review-body button", "^Approve"); await wait(500); await hold(); await mark("#review-body .status", "Approved"); await mark("#review-body p", "Approved");
  start("file"); const y = await page.evaluate(() => document.querySelector("#inspect-title").getBoundingClientRect().top + scrollY - 40); await hold(); await scrollTo(y); await hold(); await click("[data-sample]", "CapabilityStatement"); await wait(600); await hold(); await mark("#inspect-result", "");
  await open(); start("close"); await hold(); await mark(".says", "Completed"); await mark(".gap", "Nobody");
} catch (error) { console.log("STOPPED", error.message); await page.screenshot({ path: "out/stopped.jpg", type: "jpeg" }); }
writeFileSync("out/beats.json", JSON.stringify({ url: URL_, beats }, null, 1));
await browser.close(); console.log("frames", count);
