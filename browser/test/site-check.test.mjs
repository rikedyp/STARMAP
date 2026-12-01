import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkSite, REQUIRED } from "../src/site-check.mjs";

const scratch = fileURLToPath(new URL("../.test-output/", import.meta.url));

// A complete minimal site: every required file, and a manifest naming files that exist.
function site() {
  mkdirSync(scratch, { recursive: true });
  const dir = mkdtempSync(join(scratch, "site-"));
  for (const path of REQUIRED) {
    mkdirSync(join(dir, path, ".."), { recursive: true });
    writeFileSync(join(dir, path), "x");
  }
  mkdirSync(join(dir, "disk/a"), { recursive: true });
  for (const name of ["debian.erofs", "dyalog.ext4", "dyalog.snapshot.gz"]) writeFileSync(join(dir, "disk/a", name), "x");
  writeFileSync(join(dir, "disk/manifest.json"),
    JSON.stringify({ distro: "disk/a/debian.erofs", disk: "disk/a/dyalog.ext4", snapshot: "disk/a/dyalog.snapshot.gz" }));
  return dir;
}

test("requires the page, its modules, the runtime, the service worker and the licences", () => {
  for (const path of ["index.html", "app/app.mjs", "app/starmap-bridge.mjs", "app/apl-expr.mjs", "rd/boot.mjs",
    "rd/ride-session.mjs", "rd/sdk/web.mjs", "rd/sdk/unkernel.wasm", "sw.js", "sw-register.js", ".nojekyll",
    "THIRD-PARTY-NOTICES.txt", "licences/dyalog.txt", "disk/manifest.json"]) {
    assert.ok(REQUIRED.includes(path), path);
  }
  assert.equal(REQUIRED.includes("rd/page.mjs"), false);
});

test("finds no problems in a complete site", async () => {
  const dir = site();
  try {
    assert.deepEqual(await checkSite(dir), []);
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test("reports a missing required file", async () => {
  const dir = site();
  try {
    rmSync(join(dir, "app/app.mjs"));
    assert.deepEqual(await checkSite(dir), ["Missing app/app.mjs"]);
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test("reports a manifest without a snapshot, or naming a missing file", async () => {
  const dir = site();
  try {
    writeFileSync(join(dir, "disk/manifest.json"), JSON.stringify({ distro: "disk/a/debian.erofs", disk: "disk/a/gone.ext4" }));
    const problems = await checkSite(dir);
    assert.ok(problems.some((p) => /snapshot/.test(p)), problems.join("\n"));
    assert.ok(problems.some((p) => /disk\/a\/gone\.ext4/.test(p)), problems.join("\n"));
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test("reports a file over the per-file limit and a site over the total limit", async () => {
  const dir = site();
  try {
    writeFileSync(join(dir, "big.bin"), Buffer.alloc(200));
    const problems = await checkSite(dir, { fileLimit: 100, siteLimit: 150 });
    assert.ok(problems.some((p) => p.startsWith("big.bin is")), problems.join("\n"));
    assert.ok(problems.some((p) => p.startsWith("The site is")), problems.join("\n"));
  } finally {
    rmSync(dir, { recursive: true });
  }
});
