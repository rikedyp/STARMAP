import { test } from "node:test";
import assert from "node:assert/strict";
import { aplNumber, animatedSvgCall } from "../src/apl-expr.mjs";

const DEFAULTS = { start: [5, 15, 1974], end: [6, 14, 1974], time: 5, lat: 33.767, long: -117.833, fps: 15, hires: 0, skip: 1 };
const call = (changes) => animatedSvgCall({ ...DEFAULTS, ...changes });

test("formats the form defaults as an AnimatedSvg call with dates in M D Y order", () => {
  assert.equal(animatedSvgCall(DEFAULTS),
    "(15 0 1)#.Starmap.AnimatedSvg (5 15 1974)(6 14 1974) 5 33.767 ¯117.833");
});

test("writes negative numbers with high minus", () => {
  assert.equal(aplNumber(-117.833), "¯117.833");
  assert.match(call({ lat: -33.9 }), / ¯33\.9 ¯117\.833$/);
});

test("writes numbers without exponent notation", () => {
  assert.equal(aplNumber(1e-7), "0.0000001");
  assert.equal(aplNumber(-2.5e-7), "¯0.00000025");
  assert.equal(aplNumber(-0), "0");
});

test("rejects non-finite numbers", () => {
  for (const x of [NaN, Infinity, -Infinity]) assert.throws(() => aplNumber(x));
  assert.throws(() => call({ lat: NaN }));
  assert.throws(() => call({ time: Infinity }));
});

test("rejects values that are not numbers, so no text reaches the interpreter", () => {
  assert.throws(() => call({ lat: "1⋄⎕OFF" }));
  assert.throws(() => call({ time: "5" }));
  assert.throws(() => call({ start: [5, "15", 1974] }));
  assert.throws(() => call({ end: "6 14 1974" }));
});

test("rejects latitude, longitude and time out of range", () => {
  assert.throws(() => call({ lat: 90.1 }));
  assert.throws(() => call({ lat: -90.1 }));
  assert.throws(() => call({ long: 180.1 }));
  assert.throws(() => call({ long: -180.1 }));
  assert.throws(() => call({ time: -0.5 }));
  assert.throws(() => call({ time: 24.5 }));
  assert.doesNotThrow(() => call({ lat: -90, long: 180, time: 24 }));
});

test("rejects invalid dates and an end before the start", () => {
  assert.throws(() => call({ start: [13, 1, 1974] }));
  assert.throws(() => call({ start: [5, 0, 1974] }));
  assert.throws(() => call({ start: [5, 32, 1974] }));
  assert.throws(() => call({ start: [5, 15, 1974.5] }));
  assert.throws(() => call({ start: [5, 15] }));
  assert.throws(() => call({ start: [6, 15, 1974], end: [6, 14, 1974] }));
  assert.doesNotThrow(() => call({ start: [6, 14, 1974], end: [6, 14, 1974] }));
});

test("accepts skip 1 or 2 only", () => {
  assert.match(call({ skip: 2 }), /^\(15 0 2\)/);
  for (const skip of [0, 3, 1.5]) assert.throws(() => call({ skip }));
});

test("accepts fps as a positive integer up to 30", () => {
  assert.match(call({ fps: 1 }), /^\(1 0 1\)/);
  assert.match(call({ fps: 30 }), /^\(30 0 1\)/);
  for (const fps of [0, -1, 1.5, 31]) assert.throws(() => call({ fps }));
});

test("accepts hires 0 or 1 only", () => {
  assert.match(call({ hires: 1 }), /^\(15 1 1\)/);
  for (const hires of [2, -1, 0.5]) assert.throws(() => call({ hires }));
});
