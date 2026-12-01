// Restores the STARMAP snapshot from dist/ in Node, as the page does, and checks over a fresh RIDE
// client that STARMAP is loaded and computes. Needs `npm run build`. Exits non-zero on any failure.
import { createKernel, decodeSnapshot, MemoryFs } from "unkernel/node";
import { attachInterpreter, connectRide, FILES_MOUNT, guestOptions } from "../vendor/ride-dyalog/src/guest.mjs";
import { RideSession } from "../vendor/ride-dyalog/src/ride-session.mjs";
import { loadSnapshot } from "../vendor/ride-dyalog/src/snapshot.mjs";
import { readManifest } from "../vendor/ride-dyalog/src/disk-publish.mjs";
import { serve } from "../vendor/ride-dyalog/serve.mjs";
import { fileURLToPath } from "node:url";

const dist = fileURLToPath(new URL("../dist/", import.meta.url));
const started = performance.now();
const elapsed = () => `${((performance.now() - started) / 1000).toFixed(1)} s`;
const deadline = setTimeout(() => { console.error(`smoke: timed out after ${elapsed()}`); process.exit(1); }, 300_000);

const CHECKS = [
  ["#.Starmap.⎕NC'SkyAt'", "3"],
  ["#.Starmap.Jnu 1 1 1974", "2442048.5"],   // Julian date at 0h UT
  ["#.Starmap.⎕NC'StartServ' 'WebApp'", "0 0"],
  ["#.⎕NC'Load' 'Boot'", "0 0"],
];

const { server, url } = await serve({ port: 0, root: dist });
let vm, session;
try {
  const images = await readManifest(dist);
  const assets = { snapshot: url + images.snapshot, distro: url + images.distro, disk: url + images.disk };
  const snapshot = await loadSnapshot(decodeSnapshot, assets);
  if (!snapshot) throw new Error("dist/ has no snapshot");
  vm = await createKernel({
    ...guestOptions, worker: false,
    distro: assets.distro,
    disks: [{ kind: "http", url: assets.disk, readOnly: true, prefetch: false }],
    mounts: { [FILES_MOUNT]: new MemoryFs() },
    restore: snapshot,
  });
  session = new RideSession(await connectRide(vm, await attachInterpreter(vm)));
  console.log(`smoke: Dyalog ${await session.ready} ready after ${elapsed()}`);
  for (const [expression, expected] of CHECKS) {
    const output = (await session.execute(expression)).trim();
    if (output !== expected) throw new Error(`${expression} gave ${JSON.stringify(output)}, expected ${expected}`);
    console.log(`smoke: ${expression} → ${output}`);
  }
} catch (error) {
  console.error(`smoke: ${error.stack}`);
  process.exitCode = 1;
} finally {
  await session?.close().catch(() => {});
  await vm?.stop().catch(() => {});
  server.close();
  clearTimeout(deadline);
}
