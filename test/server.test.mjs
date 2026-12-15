import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { once } from "node:events";
import { fileURLToPath } from "node:url";

const serverEntry = fileURLToPath(new URL("../src/server.mjs", import.meta.url));

async function freePort() {
  const probe = createServer();
  probe.listen(0, "127.0.0.1");
  await once(probe, "listening");
  const { port } = probe.address();
  probe.close();
  await once(probe, "close");
  return port;
}

async function startServer() {
  const port = await freePort();
  const env = { ...process.env, DEMO_MODE: "true", HOST: "127.0.0.1", PORT: String(port) };
  delete env.CEREBRAS_API_KEY;
  delete env.BACKBOARD_API_KEY;

  const child = spawn(process.execPath, [serverEntry], { env, stdio: ["ignore", "pipe", "pipe"] });
  let output = "";
  child.stderr.on("data", (chunk) => (output += chunk));

  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Server did not start:\n${output}`)), 5_000);
    child.stdout.on("data", (chunk) => {
      output += chunk;
      if (output.includes("PulseRoute ready")) {
        clearTimeout(timer);
        resolve();
      }
    });
    child.once("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`Server exited with code ${code}:\n${output}`));
    });
  });

  return { base: `http://127.0.0.1:${port}`, child };
}

test("demo server serves the UI and answers in simulation mode", async (t) => {
  const { base, child } = await startServer();
  t.after(() => child.kill());

  const status = await fetch(`${base}/api/status`).then((response) => response.json());
  assert.equal(status.mode, "simulation");

  const page = await fetch(`${base}/`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get("content-type"), /text\/html/);
  assert.match(page.headers.get("content-security-policy"), /default-src 'self'/);
  assert.match(await page.text(), /PulseRoute/);

  const decide = await fetch(`${base}/api/decide`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ scenario: "Checkout is down for customers in Paris." }),
  });
  assert.equal(decide.status, 200);
  const result = await decide.json();
  assert.equal(result.mode, "simulation");
  assert.equal(result.candidates.length, 3);
  assert.equal(result.decision.selectedId, "action_1");

  const invalid = await fetch(`${base}/api/decide`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ scenario: "short" }),
  });
  assert.equal(invalid.status, 400);

  const sharedModule = await fetch(`${base}/simulation.js`);
  assert.equal(sharedModule.status, 200);
  assert.match(sharedModule.headers.get("content-type"), /javascript/);

  const missing = await fetch(`${base}/does-not-exist.js`);
  assert.equal(missing.status, 404);
});
