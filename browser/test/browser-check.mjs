// Loads the built site in headless Chromium, generates the default animation through the form and
// checks the result: an SVG with the expected frame count, byte-identical to the SVG native Dyalog
// produces for the same AnimatedSvg call. Also checks that an invalid form shows an error.
//   node test/browser-check.mjs [--pages] [--cold]
//     --pages  serve without isolation headers under a sub-path, as GitHub Pages does
//     --cold   force a cold boot (?cold)
// Needs npm run build, and dyalog on PATH for the native reference.
// CHROME_PATH selects the browser binary; otherwise Playwright's installed Chromium is used.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { serve } from "../vendor/ride-dyalog/serve.mjs";
import { animatedSvgCall } from "../src/apl-expr.mjs";

const pages = process.argv.includes("--pages");
const cold = process.argv.includes("--cold");
const TIMEOUT_MS = 300_000;
const dist = fileURLToPath(new URL("../dist/", import.meta.url));
const root = fileURLToPath(new URL("../../", import.meta.url));
const output = fileURLToPath(new URL("../.test-output/", import.meta.url));

// The form's defaults in web/index.html: 15 May to 14 June 1974, Anaheim, 05:00 UTC.
const DEFAULTS = { start: [5, 15, 1974], end: [6, 14, 1974], time: 5, lat: 33.767, long: -117.833, fps: 15, hires: 0, skip: 1 };
const DEFAULT_FRAMES = 31;

// The native reference, generated now from the same AnimatedSvg call as the page makes.
function nativeSvg(params) {
  mkdirSync(output, { recursive: true });
  const out = `${output}native.svg`;
  execFileSync("dyalog", ["-script", `${root}browser/test/native-svg.apls`], {
    env: { ...process.env, STARMAP_ROOT: root, STARMAP_CALL: animatedSvgCall(params), STARMAP_OUT: out },
    stdio: ["ignore", "ignore", "inherit"],
  });
  return readFileSync(out, "utf8");
}

const { server, url } = await serve({ port: 0, pages, root: dist });
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const started = performance.now();
const elapsed = () => `${((performance.now() - started) / 1000).toFixed(1)} s`;
const problems = [];

// Polls through reloads (the service worker reloads the page once on hosts without isolation headers).
async function until(page, predicate, what, arg) {
  const deadline = performance.now() + TIMEOUT_MS;
  for (;;) {
    try {
      const value = await page.evaluate(predicate, arg);
      if (value) return value;
    } catch (error) {
      if (!/context was destroyed|navigation/i.test(error.message)) throw error;
    }
    if (performance.now() > deadline) throw new Error(`Timed out waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

// The page sets data-state on <html>: booting, ready, failed or unsupported.
async function ready(page) {
  const state = await until(page, () => {
    const s = document.documentElement.dataset.state;
    return ["ready", "failed", "unsupported"].includes(s) && s;
  }, "the interpreter");
  if (state !== "ready") throw new Error(`Interpreter ${state}: ${await page.evaluate(() => document.getElementById("boot")?.innerText)}`);
}

// Clicks Generate and waits until the status line reports the outcome.
async function generate(page) {
  await page.click("#genSvg");
  return until(page, () => {
    const status = document.getElementById("status");
    return !document.getElementById("genSvg").disabled && /^(Done|Error)/.test(status.textContent) && status.textContent;
  }, "the generation to finish");
}

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on("pageerror", (error) => problems.push(`page error: ${error.message}`));
  page.context().on("response", (response) => {
    if (response.status() >= 400) problems.push(`HTTP ${response.status()}: ${response.url()}`);
  });
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(`console error: ${message.text()}`);
  });
  await page.goto(url + (cold ? "?cold" : ""));
  await ready(page);
  console.log(`browser-check: interpreter ready after ${elapsed()}`);

  // The default form produces the default animation.
  const status = await generate(page);
  if (status !== "Done.") throw new Error(`The default form gave "${status}"`);
  const frame = page.frameLocator("#svg-player");
  await frame.locator("svg").waitFor({ timeout: TIMEOUT_MS });
  // The SVG declares NFRAMES inside its script's function wrapper, so read it from the source.
  const browserSvg = await page.evaluate(() => fetch(document.getElementById("svg-player").src).then((r) => r.text()));
  const frames = Number(/\bNFRAMES=(\d+)/.exec(browserSvg)?.[1]);
  if (frames !== DEFAULT_FRAMES) throw new Error(`The animation has ${frames} frames, expected ${DEFAULT_FRAMES}`);
  console.log(`browser-check: default animation with ${frames} frames after ${elapsed()}`);

  // Parity: the page's SVG is the native SVG, byte for byte.
  const native = nativeSvg(DEFAULTS);
  if (browserSvg !== native) {
    const at = [...browserSvg].findIndex((c, i) => c !== native[i]);
    throw new Error(`The page's SVG (${browserSvg.length} characters) differs from the native SVG (${native.length}) at ${at}`);
  }
  console.log(`browser-check: SVG matches native (${native.length} characters) after ${elapsed()}`);

  // An invalid form reports an error and leaves the form usable.
  await page.fill("#endDate", "1974-05-01");
  const invalid = await generate(page);
  if (!invalid.startsWith("Error: ")) throw new Error(`An end date before the start gave "${invalid}"`);
  console.log(`browser-check: invalid form shows "${invalid}" after ${elapsed()}`);

  if (problems.length) throw new Error(`Unexpected errors in the page:\n${problems.join("\n")}`);
  console.log(`browser-check: passed (${pages ? "Pages simulation" : "isolation headers"}, ${cold ? "cold" : "default"} start)`);
} catch (error) {
  console.error(`browser-check: ${error.message}`);
  if (problems.length) console.error(problems.join("\n"));
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
