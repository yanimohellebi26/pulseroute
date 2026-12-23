// Dependency-free lint: runs `node --check` on every JavaScript file of the project.
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { extname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const directories = ["src", "api", "public", "test", "scripts", "eval"];

function listScripts(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return listScripts(path);
    return [".js", ".mjs"].includes(extname(entry.name)) ? [path] : [];
  });
}

const files = directories.flatMap((directory) => listScripts(join(root, directory)));
let failures = 0;

for (const file of files) {
  const result = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
  if (result.status !== 0) {
    failures += 1;
    process.stderr.write(`✗ ${relative(root, file)}\n${result.stderr}\n`);
  }
}

if (failures > 0) {
  console.error(`${failures} of ${files.length} files failed the syntax check.`);
  process.exit(1);
}
console.log(`Syntax OK for ${files.length} files.`);
