import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { stageSources } from "../src/stage.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const staged = stageSources(root);
const paths = [...staged.keys()];
const under = (dir) => paths.filter((p) => p.startsWith(`${dir}/`)).map((p) => p.slice(dir.length + 1)).sort();

const DATA_TABLES = ["STARS", "planets", "kohoutek", "moon", "BRIGHT", "STARNAMES",
  "STARCONSTELLATION", "CONSTELLATIONS", "PLANETNAMES"].map((n) => `${n}.aplf`);
const CONSTANTS = ["AXITILT", "CATEPOCH", "EQUINOX", "MOONRATIO", "TROPYR", "YRLENGTH"].map((n) => `${n}.apla`);
const SERVER = ["StartServ.aplf", "WebApp.aplc"];

test("stages every Starmap source file except the server", () => {
  const expected = readdirSync(`${root}Starmap`, { withFileTypes: true })
    .filter((e) => e.isFile() && !SERVER.includes(e.name)).map((e) => e.name).sort();
  assert.deepEqual(under("Starmap"), expected);
});

test("does not stage the Starmap tests", () => {
  assert.equal(paths.some((p) => p.startsWith("Starmap/Tests/")), false);
});

test("stages only the data tables and constants from APLSource", () => {
  assert.deepEqual(under("APLSource"), [...DATA_TABLES, ...CONSTANTS].sort());
});

test("stages the shared loader and the browser boot function", () => {
  assert.ok(staged.has("scripts/Load.aplf"));
  assert.ok(staged.has("browser/apl/Boot.aplf"));
});

test("stages each file with the repository's bytes", () => {
  for (const [path, bytes] of staged) assert.deepEqual(bytes, new Uint8Array(readFileSync(root + path)), path);
});
