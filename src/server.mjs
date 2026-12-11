import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { getConfig, loadEnvFile } from "./config.mjs";
import { runDecisionPipeline } from "./pipeline.mjs";

const publicDirectory = fileURLToPath(new URL("../public/", import.meta.url));
const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
};

await loadEnvFile();
const config = getConfig();

const server = createServer(async (request, response) => {
  setSecurityHeaders(response);

  try {
    const url = new URL(request.url, "http://localhost");

    if (request.method === "GET" && url.pathname === "/api/status") {
      return sendJson(response, 200, {
        mode: config.simulation ? "simulation" : "live",
        keysReady: config.keysReady,
        models: {
          generator: config.cerebrasModel,
          judge: config.jevModel,
        },
      });
    }

    if (request.method === "POST" && url.pathname === "/api/decide") {
      const body = await readJsonBody(request);
      const result = await runDecisionPipeline(body.scenario, config);
      return sendJson(response, 200, result);
    }

    if (request.method === "GET") {
      return await serveStatic(url.pathname, response);
    }

    return sendJson(response, 404, { error: "Not found" });
  } catch (error) {
    const clientError = /required|characters|under 2,000|JSON|body/i.test(error.message);
    const status = clientError ? 400 : error.status === 429 ? 429 : 502;
    console.error(error);
    return sendJson(response, status, {
      error: clientError ? error.message : "The decision pipeline could not complete.",
      detail: process.env.NODE_ENV === "development" ? error.message : undefined,
    });
  }
});

server.listen(config.port, config.host, () => {
  const mode = config.simulation ? "simulation" : "live";
  console.log(`PulseRoute ready at http://${config.host}:${config.port} (${mode} mode)`);
});

async function serveStatic(pathname, response) {
  const requestedPath = pathname === "/" ? "index.html" : pathname.slice(1);
  const safePath = normalize(requestedPath).replace(/^(\.\.(\/|\\|$))+/, "");
  const filePath = join(publicDirectory, safePath);

  if (!filePath.startsWith(publicDirectory)) {
    return sendJson(response, 403, { error: "Forbidden" });
  }

  try {
    const contents = await readFile(filePath);
    response.writeHead(200, {
      "Content-Type": contentTypes[extname(filePath)] || "application/octet-stream",
      "Cache-Control": "no-store",
    });
    response.end(contents);
  } catch (error) {
    if (error.code === "ENOENT") return sendJson(response, 404, { error: "Not found" });
    throw error;
  }
}

async function readJsonBody(request) {
  let body = "";
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 25_000) throw new Error("Request body is too large");
  }
  if (!body) throw new Error("A JSON body is required");
  return JSON.parse(body);
}

function sendJson(response, status, payload) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(payload));
}

function setSecurityHeaders(response) {
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("Referrer-Policy", "no-referrer");
  response.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'",
  );
}
