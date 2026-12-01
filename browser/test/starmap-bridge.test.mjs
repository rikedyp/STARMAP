import { test } from "node:test";
import assert from "node:assert/strict";
import { MemoryFs } from "unkernel/node";
import { animatedSvgCall } from "../src/apl-expr.mjs";
import { createBridge } from "../src/starmap-bridge.mjs";

const PARAMS = { start: [5, 15, 1974], end: [6, 14, 1974], time: 5, lat: 33.767, long: -117.833, fps: 15, hires: 0, skip: 1 };
const SVG = "<svg xmlns=\"http://www.w3.org/2000/svg\">☉</svg>";

// Contract with the interpreter: the expression writes the SVG to out/<n>.svg, or the APL error
// message to out/<n>.err. The fake plays the interpreter by writing one of them.
function fakeSession(files, { result = () => ({ svg: SVG }), delayMs = 0 } = {}) {
  const session = { sent: [], active: 0, maxActive: 0 };
  session.execute = async (text) => {
    session.sent.push(text);
    session.active += 1;
    session.maxActive = Math.max(session.maxActive, session.active);
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    const stem = /'(out\/\d+)\.svg'/.exec(text)[1];
    const r = result(text);
    if (r.svg !== undefined) files.writeFile(`/${stem}.svg`, new TextEncoder().encode(r.svg));
    if (r.error !== undefined) files.writeFile(`/${stem}.err`, new TextEncoder().encode(r.error));
    session.active -= 1;
    return "Computing 31 frames (skip 1)...\n";
  };
  return session;
}

test("sends one expression that runs the AnimatedSvg call and writes its result under out/", async () => {
  const files = new MemoryFs();
  const session = fakeSession(files);
  await createBridge({ session, files }).generateSvg(PARAMS);
  assert.equal(session.sent.length, 1);
  assert.ok(session.sent[0].includes(animatedSvgCall(PARAMS)));
  assert.match(session.sent[0], /⎕NPUT'out\/\d+\.svg'/);
});

test("returns the SVG the interpreter wrote and removes the file", async () => {
  const files = new MemoryFs();
  const result = await createBridge({ session: fakeSession(files), files }).generateSvg(PARAMS);
  assert.deepEqual(result, { svg: SVG });
  assert.deepEqual(files.list("/out"), []);
});

test("returns the APL error message as {error} and removes the file", async () => {
  const files = new MemoryFs();
  const session = fakeSession(files, { result: () => ({ error: "DOMAIN ERROR" }) });
  const result = await createBridge({ session, files }).generateSvg(PARAMS);
  assert.deepEqual(result, { error: "DOMAIN ERROR" });
  assert.deepEqual(files.list("/out"), []);
});

test("returns {error} when the interpreter writes neither file", async () => {
  const files = new MemoryFs();
  const session = fakeSession(files, { result: () => ({}) });
  const result = await createBridge({ session, files }).generateSvg(PARAMS);
  assert.equal(typeof result.error, "string");
});

test("returns {error} for invalid parameters without sending anything", async () => {
  const files = new MemoryFs();
  const session = fakeSession(files);
  const result = await createBridge({ session, files }).generateSvg({ ...PARAMS, lat: 91 });
  assert.equal(typeof result.error, "string");
  assert.equal(session.sent.length, 0);
});

test("returns {error} when the session fails", async () => {
  const files = new MemoryFs();
  const session = { execute: async () => { throw new Error("RIDE connection closed"); } };
  const result = await createBridge({ session, files }).generateSvg(PARAMS);
  assert.deepEqual(result, { error: "RIDE connection closed" });
});

test("serialises concurrent calls and gives each its own result", async () => {
  const files = new MemoryFs();
  let n = 0;
  const session = fakeSession(files, { delayMs: 20, result: () => ({ svg: `<svg>${++n}</svg>` }) });
  const bridge = createBridge({ session, files });
  const results = await Promise.all([bridge.generateSvg(PARAMS), bridge.generateSvg(PARAMS), bridge.generateSvg(PARAMS)]);
  assert.equal(session.maxActive, 1);
  assert.deepEqual(results, [{ svg: "<svg>1</svg>" }, { svg: "<svg>2</svg>" }, { svg: "<svg>3</svg>" }]);
  assert.equal(new Set(session.sent).size, 3);
});

test("keeps working after a failed call", async () => {
  const files = new MemoryFs();
  let first = true;
  const session = fakeSession(files, { result: () => (first ? (first = false, { error: "WS FULL" }) : { svg: SVG }) });
  const bridge = createBridge({ session, files });
  assert.deepEqual(await bridge.generateSvg(PARAMS), { error: "WS FULL" });
  assert.deepEqual(await bridge.generateSvg(PARAMS), { svg: SVG });
});
