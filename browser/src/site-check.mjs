// Checks a built site before it is published: the files the page needs are present, the disk
// manifest names files that exist, and it fits GitHub's limits (100 MB per file, 1 GB per Pages
// site). Returns a list of problems.
import { readdir, readFile, stat } from "node:fs/promises";
import { join, relative } from "node:path";

const MB = 1000 * 1000;
export const REQUIRED = [
  "index.html", "app/app.mjs", "app/apl-expr.mjs", "app/starmap-bridge.mjs", "app/boot-expression.mjs",
  "starmap/files.json",
  "rd/boot.mjs", "rd/files.mjs", "rd/guest.mjs", "rd/manifest.mjs", "rd/ride-frame.mjs", "rd/ride-session.mjs",
  "rd/snapshot.mjs", "rd/sdk/web.mjs", "rd/sdk/unkernel.wasm",
  "sw.js", "sw-register.js", ".nojekyll", "THIRD-PARTY-NOTICES.txt", "licences/dyalog.txt", "disk/manifest.json",
];
const MANIFEST_KEYS = ["distro", "disk", "snapshot"];

async function* files(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* files(path);
    else yield path;
  }
}

const isFile = (path) => stat(path).then((s) => s.isFile(), () => false);

async function manifestProblems(dir) {
  let manifest;
  try {
    manifest = JSON.parse(await readFile(join(dir, "disk/manifest.json"), "utf8"));
  } catch {
    return [];
  }
  const problems = MANIFEST_KEYS.filter((key) => typeof manifest[key] !== "string")
    .map((key) => `disk/manifest.json does not name the ${key}`);
  for (const path of Object.values(manifest)) {
    if (!await isFile(join(dir, path))) problems.push(`Missing ${path}, listed in disk/manifest.json`);
  }
  return problems;
}

export async function checkSite(dir, { fileLimit = 100 * MB, siteLimit = 1000 * MB } = {}) {
  const problems = [];
  for (const path of REQUIRED) {
    if (!await isFile(join(dir, path))) problems.push(`Missing ${path}`);
  }
  problems.push(...await manifestProblems(dir));
  let total = 0;
  for await (const path of files(dir)) {
    const { size } = await stat(path);
    total += size;
    if (size > fileLimit) problems.push(`${relative(dir, path)} is ${(size / MB).toFixed(1)} MB; GitHub's limit is ${fileLimit / MB} MB per file`);
  }
  if (total > siteLimit) problems.push(`The site is ${(total / MB).toFixed(1)} MB; GitHub Pages' limit is ${siteLimit / MB} MB`);
  return problems;
}
