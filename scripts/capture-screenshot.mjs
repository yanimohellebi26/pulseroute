// Captures docs/screenshot.jpg: starts the demo server in simulation mode, drives a
// headless Chrome through the DevTools protocol, runs one example scenario and saves
// the page. Requires Node 22+ (global WebSocket) and Chrome/Chromium.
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
  await sleep(500);
  await page.evaluate(`document.querySelector('[data-example]').click();
    document.querySelector('#decision-form').requestSubmit();`);
  await page.waitFor("!document.querySelector('#result').classList.contains('hidden')");
  await sleep(1_200); // let the meters and the confidence ring finish their transitions

  const { cssContentSize } = await page.send("Page.getLayoutMetrics");
  const height = Math.ceil(cssContentSize.height);
  await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await sleep(300);
  // JPEG keeps the README light: the background noise texture makes PNG files ~1 MB.
  const { data } = await page.send("Page.captureScreenshot", { format: "jpeg", quality: 88 });

  mkdirSync(join(root, "docs"), { recursive: true });
  writeFileSync(output, Buffer.from(data, "base64"));
  console.log(`Saved ${output} (${width}×${height})`);
  page.close();
} finally {
  server.kill();
  await chrome?.close();
}
