// Serves dist/ on the loopback with ride-dyalog's server.
//   node serve.mjs           sends COOP/COEP itself, like a configured web server
//   node serve.mjs --pages   sends no isolation headers and serves under a sub-path, like GitHub
//                            Pages, so the service worker must provide isolation
import { fileURLToPath } from "node:url";
import { serve } from "./vendor/ride-dyalog/serve.mjs";

const pages = process.argv.includes("--pages");
const { url } = await serve({ port: 8080, pages, root: fileURLToPath(new URL("dist/", import.meta.url)) });
console.log(`Serving dist/ at ${url}${pages ? " (GitHub Pages simulation)" : ""}`);
