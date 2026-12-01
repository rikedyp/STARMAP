// The repository files the guest needs to load STARMAP, keyed by repository-relative path.
// The server (StartServ, WebApp) and the tests are left out; from APLSource/ only the data tables
// and constants the modern version reads through Data are taken.
import { readdirSync, readFileSync } from "node:fs";

const SERVER = new Set(["StartServ.aplf", "WebApp.aplc"]);
const DATA = ["STARS", "planets", "kohoutek", "moon", "BRIGHT", "STARNAMES",
  "STARCONSTELLATION", "CONSTELLATIONS", "PLANETNAMES"].map((n) => `APLSource/${n}.aplf`);
const CONSTANTS = ["AXITILT", "CATEPOCH", "EQUINOX", "MOONRATIO", "TROPYR", "YRLENGTH"]
  .map((n) => `APLSource/${n}.apla`);
const LOADERS = ["scripts/Load.aplf", "browser/apl/Boot.aplf"];

export function stageSources(root) {
  const starmap = readdirSync(`${root}Starmap`, { withFileTypes: true })
    .filter((e) => e.isFile() && !SERVER.has(e.name))
    .map((e) => `Starmap/${e.name}`);
  const paths = [...starmap, ...DATA, ...CONSTANTS, ...LOADERS];
  return new Map(paths.map((p) => [p, new Uint8Array(readFileSync(root + p))]));
}

// The expression, run over RIDE from the guest's working folder, that loads the sources staged
// under `dir` and leaves only #.sm and #.Starmap behind.
export const bootExpression = (dir) =>
  `2⎕FIX'file://${dir}/scripts/Load.aplf' ⋄ 2⎕FIX'file://${dir}/browser/apl/Boot.aplf' ⋄ ` +
  `Boot'${dir}' ⋄ ⎕EX¨'Load' 'Boot'`;
