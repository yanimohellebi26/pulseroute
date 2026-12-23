// End-to-end check in headless Chrome. Without argument: serves public/ under /pulseroute/
// with no /api backend (like GitHub Pages); examples must replay and any other text must stop.
// With a URL: the deployed page must answer live (one request of the hourly quota).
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
const types = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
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

  const missing = [];
  page.on("Network.responseReceived", ({ response }) => {
    if (response.status >= 400 && !response.url.endsWith("/api/decide")) missing.push(response.url);
  });

  const read = () => page.evaluate(`({
    state: document.querySelector('#board').dataset.state,
    order: document.querySelector('#order-title').textContent,
    reason: document.querySelector('#order-reason').textContent,
    source: document.querySelector('#order-source').textContent,
    selected: document.querySelector('.route.selected h3').textContent,
    selectedVotes: document.querySelectorAll('.route.selected .lamps .on').length,
    routes: document.querySelectorAll('.route').length,
    ballots: document.querySelectorAll('#ballots tr').length,
    ledgerHidden: document.querySelector('#ledger').hidden,
    signals: document.querySelectorAll('.signal.hold, .signal.clear').length,
  })`);

  await page.goto(url);
  await page.waitFor("document.querySelectorAll('.route').length === 3", 15_000);
  const first = await read();
  check(first.source.startsWith("Recorded run"), "the page opens on a recorded example, labelled as recorded");
  check(first.ballots === 8 && first.selectedVotes > 0, "its eight votes are shown");
  check(first.signals === 1, "one signal is lit");
  check(!requests.some((line) => line.startsWith("POST")), "opening the page calls no model");

  await page.evaluate("document.querySelectorAll('#examples button')[2].click()");
  const other = await read();
  check(other.selected !== first.selected && other.routes === 3, `another example sets another route ("${other.selected}")`);

  await page.evaluate(`(() => {
    document.querySelector('#scenario').value = "My cat is asleep on the sofa and everything is fine.";
    document.querySelector('#decision-form').requestSubmit();
  })()`);
  await page.waitFor("!document.querySelector('#run-button').disabled", 30_000);
  const cat = await read();
  if (remoteUrl) {
    check(cat.source.startsWith("Live answer"), `the deployed page answers live ("${cat.source}")`);
    check(cat.ballots >= 6, `${cat.ballots} votes came back`);
    check(cat.state === "clear", `a sleeping cat needs nobody ("${cat.selected}": ${cat.reason})`);
  } else {
    check(cat.state === "hold" && cat.reason.startsWith("No model read"), "without a model, a free text stops for a person");
    check(cat.ledgerHidden && cat.selectedVotes === 0, "and no vote is invented");
  }

  check(errors.length === 0, `no uncaught page error${errors.length ? `: ${errors.join(" | ")}` : ""}`);
  check(missing.length === 0, `no missing file${missing.length ? `: ${missing.join(", ")}` : ""}`);
  page.close();
} finally {
  await chrome?.close();
  staticHost?.close();
}

if (failures.length) {
  console.error(`\n${failures.length} check(s) failed.`);
  process.exit(1);
}
console.log("\nPage OK.");
