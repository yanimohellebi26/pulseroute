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
  delete env.VERTEX_API_KEY;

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

test("demo server serves the UI and answers without a model", async (t) => {
  const { base, child } = await startServer();
  t.after(() => child.kill());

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
  assert.equal(result.route.outcome, "hold", "no model read it, so it waits for a person");

  const invalid = await fetch(`${base}/api/decide`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ scenario: "short" }),
  });
  assert.equal(invalid.status, 400);

  const broken = await fetch(`${base}/api/decide`, { method: "POST", body: "{not json" });
  assert.equal(broken.status, 400);

  const sharedModule = await fetch(`${base}/simulation.js`);
  assert.equal(sharedModule.status, 200);
  assert.match(sharedModule.headers.get("content-type"), /javascript/);

  const missing = await fetch(`${base}/does-not-exist.js`);
  assert.equal(missing.status, 404);
});

test("the hosted function answers the same way and refuses broken input", async () => {
  process.env.DEMO_MODE = "true";
  const { POST } = await import("../api/decide.mjs");
  const post = (body) => POST(new Request("https://example.test/api/decide", { method: "POST", body }));

  const answer = await post(JSON.stringify({ scenario: "Checkout is down for customers in Paris." }));
  assert.equal(answer.status, 200);
  assert.equal(answer.headers.get("cache-control"), "no-store");
  assert.equal((await answer.json()).mode, "simulation");
  assert.equal((await post("{not json")).status, 400);
  assert.equal((await post(JSON.stringify({ scenario: "short" }))).status, 400);
  assert.equal((await post("x".repeat(25_001))).status, 413);
});
