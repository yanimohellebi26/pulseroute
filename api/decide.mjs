// Vercel function. The Gemini key is read here, on the server, and never reaches the page.
import { getConfig } from "../src/config.mjs";
import { handleDecide } from "../src/decide.mjs";
import { createLimiter } from "../src/limits.mjs";

const config = getConfig();
const hit = createLimiter(config.limits);

export async function POST(request) {
  const text = await request.text();
  if (text.length > 25_000) return Response.json({ error: "Request body is too large" }, { status: 413 });
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    return Response.json({ error: "A JSON body is required" }, { status: 400 });
  }
  // Vercel sets this header itself and overwrites whatever the client sent.
  const visitor = request.headers.get("x-real-ip") || "unknown";
  const { status, headers, payload } = await handleDecide({ body, visitor }, { config, hit });
  return Response.json(payload, { status, headers: { "Cache-Control": "no-store", ...headers } });
}
