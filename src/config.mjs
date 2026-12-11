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
  const requestedMode = (env.DEMO_MODE || "auto").toLowerCase();
  const validModes = new Set(["auto", "true", "false"]);
  if (!validModes.has(requestedMode)) {
    throw new Error("DEMO_MODE must be auto, true, or false");
  }

  const keysReady = Boolean(env.CEREBRAS_API_KEY && env.BACKBOARD_API_KEY);
  const simulation = requestedMode === "true" || (requestedMode === "auto" && !keysReady);

  if (requestedMode === "false" && !keysReady) {
    throw new Error(
      "Live mode requires CEREBRAS_API_KEY and BACKBOARD_API_KEY. Use DEMO_MODE=auto to fall back to simulation.",
    );
  }

  return {
    host: env.HOST || "127.0.0.1",
    port: Number(env.PORT || 3000),
    simulation,
    keysReady,
    cerebrasApiKey: env.CEREBRAS_API_KEY,
    cerebrasModel: env.CEREBRAS_MODEL || "qwen-3.8-27b",
    backboardApiKey: env.BACKBOARD_API_KEY,
    jevModel: env.JEV_MODEL || "jev-latest",
  };
}
