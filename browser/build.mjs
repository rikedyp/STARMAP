// Builds the static site into dist/: the STARMAP page (web/index.html) and its modules in app/,
// the ride-dyalog runtime and unkernel SDK in rd/, the guest disk images at content-derived paths,
// licences, the service worker, and the STARMAP sources in starmap/ (listed in starmap/files.json)
// for a start without the snapshot. make-snapshot.mjs then adds the snapshot with STARMAP loaded.
// Needs npm ci, and local/debian.erofs and local/dyalog.ext4 from npm run prepare-guest.
import { cp, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { publishImage, writeManifest } from "./vendor/ride-dyalog/src/disk-publish.mjs";
import { sdkModules } from "./vendor/ride-dyalog/src/sdk-files.mjs";
import { stageSources } from "./src/stage.mjs";
import { STAGE } from "./src/boot-expression.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const root = fileURLToPath(new URL("../", import.meta.url));
const dist = `${here}dist/`;
const vendor = `${here}vendor/ride-dyalog/`;
const local = `${vendor}local/`;
const sdk = `${here}node_modules/unkernel/dist/`;
const web = `${here}../web/`;

// The runtime modules the page needs to boot or restore the guest and talk to it over RIDE;
// RIDE's own page (page.mjs, ws-shim.mjs) is not shipped.
const APP = ["app.mjs", "apl-expr.mjs", "starmap-bridge.mjs", "boot-expression.mjs"];
const RUNTIME = ["boot.mjs", "files.mjs", "files-mode.mjs", "file-store-idb.mjs", "guest.mjs", "manifest.mjs",
  "readiness.mjs", "ride-frame.mjs", "ride-session.mjs", "snapshot.mjs"];

const exists = (path) => stat(path).then(() => true, () => false);
async function need(path, hint) {
  if (!await exists(path)) throw new Error(`Missing ${path}. ${hint}`);
}
const readOptional = (path) => readFile(path, "utf8").catch(() => undefined);

function section(title, ...bodies) {
  return [`${title}\n${"=".repeat(Math.max(title.length, 40))}`, ...bodies.filter(Boolean).map((b) => b.trim())].join("\n\n");
}

async function notices() {
  const parts = [
    "THIRD-PARTY SOFTWARE NOTICES\n\nThis site distributes the components listed below under their own licences. The Dyalog APL\ninterpreter in disk/dyalog.ext4 is covered by licences/dyalog.txt.",
    section("ride-dyalog (https://github.com/abrudz/ride-dyalog)", await readFile(`${vendor}LICENSE`, "utf8")),
    section("unkernel (https://github.com/pithings/unkernel)",
      await readOptional(`${sdk}../LICENSE`), await readOptional(`${sdk}../LICENSE-MIT`), await readOptional(`${sdk}../THIRD-PARTY.md`)),
  ];
  return `${parts.join("\n\n\n")}\n`;
}

await need(`${sdk}web.mjs`, "Run npm ci.");
for (const name of ["debian.erofs", "dyalog.ext4", "dyalog-LICENSE"]) await need(local + name, "Run npm run prepare-guest.");

await rm(dist, { recursive: true, force: true });
await mkdir(`${dist}rd/sdk/_chunks`, { recursive: true });
await mkdir(`${dist}app`, { recursive: true });
await cp(`${web}index.html`, `${dist}index.html`);
for (const name of APP) await cp(`${here}src/${name}`, `${dist}app/${name}`);
const staged = stageSources(root);
for (const [path, bytes] of staged) {
  await mkdir(dirname(`${dist}${STAGE}/${path}`), { recursive: true });
  await writeFile(`${dist}${STAGE}/${path}`, bytes);
}
await writeFile(`${dist}${STAGE}/files.json`, JSON.stringify([...staged.keys()]));
for (const name of ["sw.js", "sw-register.js"]) await cp(`${vendor}src/${name}`, dist + name);
for (const name of RUNTIME) await cp(`${vendor}src/${name}`, `${dist}rd/${name}`);
for (const name of [...await sdkModules(sdk), "unkernel.wasm"]) await cp(sdk + name, `${dist}rd/sdk/${name}`);
await writeManifest(dist, {
  distro: await publishImage(`${local}debian.erofs`, dist, "debian.erofs"),
  disk: await publishImage(`${local}dyalog.ext4`, dist, "dyalog.ext4"),
});
await writeFile(`${dist}THIRD-PARTY-NOTICES.txt`, await notices());
await mkdir(`${dist}licences`, { recursive: true });
await cp(`${local}dyalog-LICENSE`, `${dist}licences/dyalog.txt`);
// GitHub Pages runs Jekyll by default, which drops paths starting with "_" (rd/sdk/_chunks).
await writeFile(`${dist}.nojekyll`, "");
console.log(`Built ${dist}`);
