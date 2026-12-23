import { readFile } from "node:fs/promises";

export async function loadEnvFile(path = ".env") {
  try {
    const source = await readFile(path, "utf8");

    for (const rawLine of source.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;

      const separator = line.indexOf("=");
      if (separator < 1) continue;

      const key = line.slice(0, separator).trim();
      let value = line.slice(separator + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }

      if (!(key in process.env)) process.env[key] = value;
    }
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

export function getConfig(env = process.env) {
  const read = (name, fallback) => env[name]?.trim() || fallback;
  const mode = read("DEMO_MODE", "auto").toLowerCase();
  if (!["auto", "true", "false"].includes(mode)) {
    throw new Error("DEMO_MODE must be auto, true, or false");
  }

  const ready = {
    gemini: Boolean(read("VERTEX_API_KEY") && read("VERTEX_PROJECT")),
    cerebras: Boolean(read("CEREBRAS_API_KEY") && read("BACKBOARD_API_KEY")),
  };
  const provider = read("PROVIDER", ready.gemini || !ready.cerebras ? "gemini" : "cerebras").toLowerCase();
  if (!(provider in ready)) throw new Error("PROVIDER must be gemini or cerebras");

  const keysReady = ready[provider];
  if (mode === "false" && !keysReady) {
    throw new Error(
      "Live mode requires VERTEX_API_KEY and VERTEX_PROJECT, or CEREBRAS_API_KEY and BACKBOARD_API_KEY. Use DEMO_MODE=auto to run without a model.",
    );
  }

  return {
    host: read("HOST", "127.0.0.1"),
    port: Number(read("PORT", 3000)),
    provider,
    keysReady,
    simulation: mode === "true" || !keysReady,
    gemini: {
      apiKey: read("VERTEX_API_KEY"),
      project: read("VERTEX_PROJECT"),
      location: read("VERTEX_LOCATION", "global"),
      model: read("GEMINI_MODEL", "gemini-3.5-flash"),
      voteModel: read("GEMINI_VOTE_MODEL", "gemini-3.5-flash-lite"),
    },
    cerebrasApiKey: read("CEREBRAS_API_KEY"),
    cerebrasModel: read("CEREBRAS_MODEL", "qwen-3.8-27b"),
    backboardApiKey: read("BACKBOARD_API_KEY"),
    jevModel: read("JEV_MODEL", "jev-latest"),
    limits: {
      perHour: Number(read("LIMIT_PER_HOUR", 10)),
      perDay: Number(read("LIMIT_PER_DAY", 200)),
    },
  };
}
