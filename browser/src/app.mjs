// Page entry point for the STARMAP site: starts the in-browser interpreter (warm from the snapshot
// with STARMAP loaded, or cold), connects one RIDE session to it, loads STARMAP from starmap/ if
// the interpreter started without the snapshot, and exposes the bridge as
// window.starmap for the form in index.html. Status is shown in #boot and mirrored to
// <html data-state> (booting, ready, failed, unsupported) for tests.
// Paths are those of dist/: this module is served from app/, the ride-dyalog runtime from rd/.
// Files are transient: the files mount is an in-memory folder that is never saved, since
// IndexedDB on *.github.io is shared by every Pages site of the account.
import * as sdk from "../rd/sdk/web.mjs";
import { createRuntime } from "../rd/boot.mjs";
import { loadManifest } from "../rd/manifest.mjs";
import { RideSession } from "../rd/ride-session.mjs";
import { createBridge } from "./starmap-bridge.mjs";
import { bootExpression, STAGE } from "./boot-expression.mjs";

const el = (id) => document.getElementById(id);
const boot = el("boot");
const message = el("bootmsg");
const detail = el("bootdetail");

const MESSAGES = {
  loading: "Loading.",
  resuming: "Starting the interpreter with STARMAP loaded.",
  downloading: "Downloading Linux.",
  booting: "Booting Linux.",
  starting: "Starting Dyalog APL. A cold start takes about half a minute.",
  loadingStarmap: "Loading STARMAP.",
  unsupported: "This browser cannot run STARMAP. It needs WebAssembly JSPI: Chrome or Edge 137 or later, " +
    "Firefox 153 or later, or Safari 27 or later.",
  exited: "The interpreter has ended. Reload the page to start it again.",
  failed: "The interpreter could not be started.",
};
const STATE = { unsupported: "unsupported", exited: "failed", failed: "failed", ready: "ready" };
const FINAL = new Set(["unsupported", "exited", "failed"]);
let current;

function show(status) {
  // The first final state explains what happened; later ones are consequences of it.
  if (FINAL.has(current)) return;
  current = status.state;
  document.documentElement.dataset.state = STATE[current] ?? "booting";
  boot.hidden = current === "ready";
  message.textContent = current === "downloading" && status.total
    ? `Downloading Linux (${(status.loaded / 2 ** 20).toFixed(1)} of ${(status.total / 2 ** 20).toFixed(1)} MiB).`
    : MESSAGES[current] ?? "";
  detail.hidden = !status.detail;
  detail.textContent = status.detail ?? "";
}

show({ state: "loading" });
const files = new sdk.MemoryFs();
const site = new URL("../", import.meta.url).href;
const assets = await loadManifest(site).catch((error) => {
  show({ state: "failed", detail: error.message });
  return undefined;
});

// Copies the staged sources from starmap/ into the files mount, loads them, and removes them.
async function loadStarmap(session) {
  show({ state: "loadingStarmap" });
  const fetchOk = async (path) => {
    const response = await fetch(new URL(path, site));
    if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
    return response;
  };
  const paths = await (await fetchOk(`${STAGE}/files.json`)).json();
  await Promise.all(paths.map(async (path) => {
    const bytes = new Uint8Array(await (await fetchOk(`${STAGE}/${path}`)).arrayBuffer());
    files.writeFile(`/${STAGE}/${path}`, bytes);
  }));
  const output = await session.execute(bootExpression(STAGE));
  files.rm(`/${STAGE}`, { recursive: true });
  if (output.trim()) throw new Error(`Loading STARMAP failed:\n${output}`);
}

if (assets && await window.rideDyalogIsolation !== "reloading") {
  const runtime = createRuntime({
    sdk, assets, files,
    cold: new URLSearchParams(location.search).has("cold"),
    onStatus: show,
  });
  try {
    const session = new RideSession(await runtime.connect());
    await session.ready;
    // A cold start, or the runtime's fallback when the snapshot cannot be used, has no STARMAP.
    if ((await session.execute("#.⎕NC⊂'Starmap'")).trim() !== "9") await loadStarmap(session);
    window.starmap = createBridge({ session, files });
    show({ state: "ready" });
    el("genSvg").disabled = false;
  } catch (error) {
    show({ state: "failed", detail: error.message });
  }
}
