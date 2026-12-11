// Captures docs/screenshot.jpg: starts the demo server in simulation mode, drives a
// headless Chrome through the DevTools protocol, runs one example scenario and saves
// the page. Requires Node 22+ (global WebSocket) and Chrome/Chromium.
//   CHROME_PATH=/usr/bin/chromium node scripts/capture-screenshot.mjs
import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { createServer } from "node:net";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const output = join(root, "docs", "screenshot.jpg");
const chromePath = process.env.CHROME_PATH || "google-chrome";
const width = 1440;

async function freePort() {
  const probe = createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const { port } = probe.address();
  probe.close();
  await once(probe, "close");
  return port;
}

function waitForLine(child, pattern, label) {
  return new Promise((resolve, reject) => {
    let buffer = "";
    const timer = setTimeout(() => reject(new Error(`${label} did not start:\n${buffer}`)), 15_000);
    const onData = (chunk) => {
      buffer += chunk;
      const match = buffer.match(pattern);
      if (match) {
        clearTimeout(timer);
        resolve(match);
      }
    };
    child.stdout?.on("data", onData);
    child.stderr?.on("data", onData);
    child.once("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`${label} exited with code ${code}:\n${buffer}`));
    });
  });
}

function connect(url) {
  const socket = new WebSocket(url);
  const pending = new Map();
  const listeners = new Map();
  let nextId = 0;

  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      message.error ? reject(new Error(message.error.message)) : resolve(message.result);
    } else if (message.method && listeners.has(message.method)) {
      listeners.get(message.method)(message.params);
      listeners.delete(message.method);
    }
  });

  return new Promise((resolve, reject) => {
    socket.addEventListener("error", reject, { once: true });
    socket.addEventListener("open", () =>
      resolve({
        send(method, params = {}) {
          const id = ++nextId;
          socket.send(JSON.stringify({ id, method, params }));
          return new Promise((done, fail) => pending.set(id, { resolve: done, reject: fail }));
        },
        next(method) {
          return new Promise((done) => listeners.set(method, done));
        },
        close: () => socket.close(),
      }),
    );
  });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const port = await freePort();
const serverEnv = { ...process.env, DEMO_MODE: "true", HOST: "127.0.0.1", PORT: String(port) };
const server = spawn(process.execPath, [join(root, "src", "server.mjs")], { env: serverEnv });
const profile = mkdtempSync(join(tmpdir(), "pulseroute-chrome-"));
let chrome;
let closeBrowser;

try {
  await waitForLine(server, /PulseRoute ready/, "Server");

  chrome = spawn(chromePath, [
    "--headless=new",
    "--disable-gpu",
    "--no-first-run",
    "--no-default-browser-check",
    "--hide-scrollbars",
    "--remote-debugging-port=0",
    `--user-data-dir=${profile}`,
    `--window-size=${width},1000`,
    "about:blank",
  ]);
  const [browserUrl, debugPort] = await waitForLine(
    chrome,
    /ws:\/\/[^:\s]+:(\d+)\/devtools\/browser\/\S+/,
    "Chrome",
  );
  closeBrowser = async () => {
    const browser = await connect(browserUrl);
    browser.send("Browser.close").catch(() => {}); // Chrome may exit before replying
  };

  const targets = await fetch(`http://127.0.0.1:${debugPort}/json/list`).then((r) => r.json());
  const page = await connect(targets.find((target) => target.type === "page").webSocketDebuggerUrl);

  await page.send("Page.enable");
  await page.send("Emulation.setDeviceMetricsOverride", {
    width,
    height: 1000,
    deviceScaleFactor: 1,
    mobile: false,
  });
  const loaded = page.next("Page.loadEventFired");
  await page.send("Page.navigate", { url: `http://127.0.0.1:${port}/` });
  await loaded;
  await sleep(500);

  await page.send("Runtime.evaluate", {
    expression: `document.querySelector('[data-example]').click();
      document.querySelector('#decision-form').requestSubmit();`,
  });

  for (let attempt = 0; attempt < 50; attempt += 1) {
    const { result } = await page.send("Runtime.evaluate", {
      expression: "!document.querySelector('#result').classList.contains('hidden')",
      returnByValue: true,
    });
    if (result.value) break;
    await sleep(100);
  }
  await sleep(1_200); // let the meters and the confidence ring finish their transitions

  const { cssContentSize } = await page.send("Page.getLayoutMetrics");
  const height = Math.ceil(cssContentSize.height);
  await page.send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await sleep(300);
  // JPEG keeps the README light: the background noise texture makes PNG files ~1 MB.
  const { data } = await page.send("Page.captureScreenshot", { format: "jpeg", quality: 88 });

  mkdirSync(join(root, "docs"), { recursive: true });
  writeFileSync(output, Buffer.from(data, "base64"));
  console.log(`Saved ${output} (${width}×${height})`);
  page.close();
} finally {
  server.kill();
  if (chrome && chrome.exitCode === null) {
    const exited = once(chrome, "exit");
    await Promise.race([closeBrowser?.().then(() => exited), sleep(5_000)]).catch(() => {});
    if (chrome.exitCode === null) chrome.kill("SIGKILL");
    await Promise.race([exited, sleep(2_000)]);
  }
  // Chrome helper processes may still flush the profile for a moment after exit.
  await rm(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }).catch((error) =>
    console.warn(`Could not remove the temporary Chrome profile ${profile}: ${error.message}`),
  );
}
