// Takes the warm-start snapshot after build.mjs, with STARMAP loaded. Boots dist/ over local HTTP
// as the page does (the snapshot records each disk by the URL it was read from; the page points
// those records at its own URLs), loads the staged sources over RIDE, closes the RIDE session,
// waits until Dyalog is idle and saves the VM to dist/disk/dyalog.snapshot.gz.
// The staged sources are only in the build's files mount; the page supplies its own, and the
// loaded code lives in the workspace.
import { createKernel, encodeSnapshot, MemoryFs } from "unkernel/node";
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { serve } from "./vendor/ride-dyalog/serve.mjs";
import { connectRide, FILES_MOUNT, guestOptions, mountInterpreter, startInterpreter, waitUntilIdle }
  from "./vendor/ride-dyalog/src/guest.mjs";
import { RideSession } from "./vendor/ride-dyalog/src/ride-session.mjs";
import { readManifest, writeManifest } from "./vendor/ride-dyalog/src/disk-publish.mjs";
import { SNAPSHOT_FILE } from "./vendor/ride-dyalog/src/snapshot.mjs";
import { stageSources } from "./src/stage.mjs";
import { bootExpression, STAGE } from "./src/boot-expression.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const root = fileURLToPath(new URL("../", import.meta.url));
const dist = `${here}dist/`;
const started = performance.now();
const seconds = () => ((performance.now() - started) / 1000).toFixed(1);

const files = new MemoryFs();
for (const [path, bytes] of stageSources(root)) files.writeFile(`/${STAGE}/${path}`, bytes);

const { server, url } = await serve({ port: 0, root: dist });
let vm, session;
try {
  const images = await readManifest(dist);
  vm = await createKernel({
    ...guestOptions, worker: false,
    distro: url + images.distro,
    disks: [{ kind: "http", url: url + images.disk, readOnly: true, prefetch: false }],
    mounts: { [FILES_MOUNT]: files },
  });
  await mountInterpreter(vm);
  const interpreter = await startInterpreter(vm);
  session = new RideSession(await connectRide(vm, interpreter));
  await session.ready;
  // Output is empty on success; anything else is an APL error report.
  const output = await session.execute(bootExpression(STAGE));
  if (output.trim()) throw new Error(`Loading STARMAP failed:\n${output}`);
  await session.close();
  session = undefined;
  files.rm(`/${STAGE}`, { recursive: true });
  await Promise.race([
    waitUntilIdle(vm, interpreter.pid),
    interpreter.exited.then((exit) => { throw new Error(`Dyalog ended while loading (${JSON.stringify(exit)})`); }),
  ]);
  const readyAfter = seconds();
  const snapshot = await vm.snapshot({ stop: true });
  vm = undefined;
  const bytes = gzipSync(encodeSnapshot(snapshot), { level: 9 });
  await writeFile(`${dist}disk/${SNAPSHOT_FILE}`, bytes);
  await writeManifest(dist, { snapshot: `disk/${SNAPSHOT_FILE}` });
  console.log(`Snapshot of Dyalog with STARMAP loaded, idle after ${readyAfter} s: dist/disk/${SNAPSHOT_FILE} ` +
    `(${(bytes.length / 2 ** 20).toFixed(1)} MiB)`);
} catch (error) {
  console.error(`make-snapshot: ${error.stack}`);
  process.exitCode = 1;
} finally {
  await session?.close().catch(() => {});
  await vm?.stop().catch(() => {});
  server.close();
}
