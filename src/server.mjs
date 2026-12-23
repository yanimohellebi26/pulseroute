import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { getConfig, loadEnvFile } from "./config.mjs";
import { handleDecide } from "./decide.mjs";
import { createLimiter } from "./limits.mjs";

const publicDirectory = fileURLToPath(new URL("../public/", import.meta.url));
const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};

await loadEnvFile();
const config = getConfig();
const hit = createLimiter(config.limits);

const server = createServer(async (request, response) => {
  setSecurityHeaders(response);

  try {
    const url = new URL(request.url, "http://localhost");

    if (request.method === "POST" && url.pathname === "/api/decide") {
      const body = await readJsonBody(request);
      const visitor = request.socket.remoteAddress;
      const { status, headers, payload } = await handleDecide({ body, visitor }, { config, hit });
      return sendJson(response, status, payload, headers);
    }

    if (request.method === "GET") {
      return await serveStatic(url.pathname, response);
    }

    return sendJson(response, 404, { error: "Not found" });
  } catch (error) {
    if (error instanceof SyntaxError) return sendJson(response, 400, { error: "A JSON body is required" });
    if (error.status) return sendJson(response, error.status, { error: error.message });
    console.error(error);
    return sendJson(response, 500, { error: "The server could not answer." });
  }
});

server.listen(config.port, config.host, () => {
  const mode = config.simulation ? "simulation" : `live, ${config.provider}`;
  console.log(`PulseRoute ready at http://${config.host}:${config.port} (${mode})`);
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
    if (body.length > 25_000) throw Object.assign(new Error("Request body is too large"), { status: 413 });
  }
  return JSON.parse(body);
}

function sendJson(response, status, payload, headers = {}) {
  response.writeHead(status, { ...headers, "Content-Type": "application/json; charset=utf-8" });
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
