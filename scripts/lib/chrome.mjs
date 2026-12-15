// Minimal headless Chrome driver over the DevTools protocol, without dependencies.
// Requires Node 22+ (global WebSocket) and Chrome/Chromium (CHROME_PATH to override).
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { createServer } from "node:net";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function freePort() {
  const probe = createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const { port } = probe.address();
  probe.close();
  await once(probe, "close");
  return port;
}

export function waitForLine(child, pattern, label, timeoutMs = 15_000) {
  return new Promise((resolve, reject) => {
    let buffer = "";
    const timer = setTimeout(() => reject(new Error(`${label} did not start:\n${buffer}`)), timeoutMs);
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
  const waiters = new Map();
  const subscribers = new Map();
  let nextId = 0;

  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      message.error ? reject(new Error(message.error.message)) : resolve(message.result);
      return;
    }
    if (!message.method) return;
    waiters.get(message.method)?.(message.params);
    waiters.delete(message.method);
    for (const callback of subscribers.get(message.method) || []) callback(message.params);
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
          return new Promise((done) => waiters.set(method, done));
        },
        on(method, callback) {
          subscribers.set(method, [...(subscribers.get(method) || []), callback]);
        },
        close: () => socket.close(),
      }),
    );
  });
}

export async function launchChrome({ width = 1440, height = 1000 } = {}) {
  const profile = mkdtempSync(join(tmpdir(), "pulseroute-chrome-"));
  const chrome = spawn(process.env.CHROME_PATH || "google-chrome", [
    "--headless=new",
    "--disable-gpu",
    "--no-first-run",
    "--no-default-browser-check",
    "--hide-scrollbars",
    "--remote-debugging-port=0",
    `--user-data-dir=${profile}`,
    `--window-size=${width},${height}`,
    "about:blank",
  ]);

  async function close() {
    if (chrome.exitCode === null) {
      const exited = once(chrome, "exit");
      try {
        const [browserUrl] = await Promise.race([started, sleep(1_000).then(() => [])]);
        if (browserUrl) {
          const browser = await connect(browserUrl);
          browser.send("Browser.close").catch(() => {}); // Chrome may exit before replying
        }
      } catch {
        // fall through to SIGKILL below
      }
      await Promise.race([exited, sleep(5_000)]);
      if (chrome.exitCode === null) chrome.kill("SIGKILL");
      await Promise.race([exited, sleep(2_000)]);
    }
    // Chrome helper processes may still flush the profile for a moment after exit.
    await rm(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }).catch((error) =>
      console.warn(`Could not remove the temporary Chrome profile ${profile}: ${error.message}`),
    );
  }

  const started = waitForLine(chrome, /ws:\/\/[^:\s]+:(\d+)\/devtools\/browser\/\S+/, "Chrome");
  try {
    const [, debugPort] = await started;
    const targets = await fetch(`http://127.0.0.1:${debugPort}/json/list`).then((r) => r.json());
    const page = await connect(targets.find((target) => target.type === "page").webSocketDebuggerUrl);
    await page.send("Page.enable");
    await page.send("Runtime.enable");
    await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });

    page.goto = async (url) => {
      const loaded = page.next("Page.loadEventFired");
      await page.send("Page.navigate", { url });
      await loaded;
    };
    page.evaluate = async (expression) => {
      const { result, exceptionDetails } = await page.send("Runtime.evaluate", {
        expression,
        returnByValue: true,
        awaitPromise: true,
      });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
      return result.value;
    };
    page.waitFor = async (expression, timeoutMs = 5_000) => {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        if (await page.evaluate(expression)) return;
        await sleep(100);
      }
      throw new Error(`Timed out waiting for: ${expression}`);
    };

    return { page, close };
  } catch (error) {
    await close();
    throw error;
  }
}
