// Captures docs/screenshot.jpg: starts the server without a model and saves the control panel
// as the page opens, on its first recorded example. Requires Node 22+ (global WebSocket) and Chrome/Chromium.
//   CHROME_PATH=/usr/bin/chromium node scripts/capture-screenshot.mjs
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { freePort, launchChrome, sleep, waitForLine } from "./lib/chrome.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const output = join(root, "docs", "screenshot.jpg");
const width = 1440;

const port = await freePort();
const serverEnv = { ...process.env, DEMO_MODE: "true", HOST: "127.0.0.1", PORT: String(port) };
const server = spawn(process.execPath, [join(root, "src", "server.mjs")], { env: serverEnv });
let chrome;

try {
  await waitForLine(server, /PulseRoute ready/, "Server");
  chrome = await launchChrome({ width, height: 1000 });
  const { page } = chrome;

  await page.goto(`http://127.0.0.1:${port}/`);
  await page.waitFor("document.querySelectorAll('.route').length === 3");
  await sleep(1_500); // the route lights up tile by tile
  const height = await page.evaluate("Math.ceil(document.querySelector('#board').getBoundingClientRect().bottom + 24)");
  await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await sleep(300);
  const { data } = await page.send("Page.captureScreenshot", { format: "jpeg", quality: 88 });

  mkdirSync(join(root, "docs"), { recursive: true });
  writeFileSync(output, Buffer.from(data, "base64"));
  console.log(`Saved ${output} (${width}×${height})`);
  page.close();
} finally {
  server.kill();
  await chrome?.close();
}
