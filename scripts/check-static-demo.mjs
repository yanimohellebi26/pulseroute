// End-to-end check of the keyless static demo. Serves public/ under /pulseroute/ with a
// plain static server and no /api backend (like GitHub Pages), then drives headless
// Chrome: the page must switch to in-browser simulation and route both example kinds.
// Requires Node 22+ and Chrome/Chromium.
//   npm run e2e:static                                         # local copy of public/
//   npm run e2e:static -- https://pulseroute-tawny.vercel.app/  # deployed demo
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { once } from "node:events";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { launchChrome } from "./lib/chrome.mjs";

const publicDirectory = fileURLToPath(new URL("../public/", import.meta.url));
const prefix = "/pulseroute/";
const types = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript" };
const requests = [];
const remoteUrl = process.argv[2];

const staticHost = remoteUrl ? null : createServer(async (request, response) => {
  const { pathname } = new URL(request.url, "http://localhost");
  const relative = pathname === prefix ? "index.html" : pathname.slice(prefix.length);
  const filePath = join(publicDirectory, normalize(relative));
  if (!pathname.startsWith(prefix) || !filePath.startsWith(publicDirectory)) {
    response.writeHead(404, { "Content-Type": "text/html" }).end("<h1>404</h1>");
    return;
  }
  try {
    const body = await readFile(filePath);
    response.writeHead(200, { "Content-Type": types[extname(filePath)] || "application/octet-stream" }).end(body);
  } catch {
    response.writeHead(404, { "Content-Type": "text/html" }).end("<h1>404</h1>");
  }
});
let url = remoteUrl;
if (staticHost) {
  staticHost.listen(0, "127.0.0.1");
  await once(staticHost, "listening");
  url = `http://127.0.0.1:${staticHost.address().port}${prefix}`;
}

const failures = [];
const check = (condition, message) => {
  console.log(`${condition ? "✓" : "✗"} ${message}`);
  if (!condition) failures.push(message);
};

let chrome;
try {
  chrome = await launchChrome({ width: 1280, height: 900 });
  const { page } = chrome;
  const errors = [];
  page.on("Runtime.exceptionThrown", ({ exceptionDetails }) =>
    errors.push(exceptionDetails.exception?.description || exceptionDetails.text),
  );
  page.on("Network.requestWillBeSent", ({ request }) => requests.push(`${request.method} ${request.url}`));
  await page.send("Network.enable");

  await page.goto(url);
  await page.waitFor("document.querySelector('#status-label').textContent.includes('Static')", 15_000);
  check(true, `badge switches to static mode at ${url}`);

  async function run(scenario) {
    await page.evaluate(`(() => {
      document.querySelector('#scenario').value = ${JSON.stringify(scenario)};
      document.querySelector('#decision-form').requestSubmit();
    })()`);
    await page.waitFor("!document.querySelector('#run-button').disabled && !document.querySelector('#result').classList.contains('hidden')");
    return page.evaluate(`({
      title: document.querySelector('#selected-title').textContent,
      route: document.querySelector('#route-label').textContent,
      timing: document.querySelector('#timing-detail').textContent,
      candidates: document.querySelectorAll('#candidates .candidate').length,
    })`);
  }

  const calm = await run("A strategic prospect wants a custom feature in 48 hours.");
  check(calm.candidates === 3, "three candidate actions are rendered");
  check(calm.title === "Run a narrow probe", `non-urgent signal selects the probe (got "${calm.title}")`);
  check(calm.route === "Ready for reversible execution", "low review probability routes to reversible execution");
  check(calm.timing.startsWith("sample"), `simulated latencies are labelled as samples ("${calm.timing}")`);

  const urgent = await run("Checkout outage for every EU customer since the last release.");
  check(urgent.title === "Stabilize first", `urgent signal selects stabilization (got "${urgent.title}")`);
  check(urgent.route === "Queue for human approval", "high review probability is queued for a human");

  check(errors.length === 0, `no uncaught page error${errors.length ? `: ${errors.join(" | ")}` : ""}`);
  check(requests.length > 0, `network activity was recorded (${requests.length} requests)`);
  check(!requests.some((line) => line.startsWith("POST")), "the page sent no POST request");
  page.close();
} finally {
  await chrome?.close();
  staticHost?.close();
}

if (failures.length) {
  console.error(`\n${failures.length} check(s) failed.`);
  process.exit(1);
}
console.log("\nStatic demo OK.");
