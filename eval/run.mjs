// Runs the labelled situations through the live pipeline and writes eval/results.json.
// 9 model calls per situation, 135 in total, five situations at a time.
// Needs VERTEX_API_KEY and VERTEX_PROJECT in .env.
//   npm run eval
import { readFile, writeFile } from "node:fs/promises";
import { getConfig, loadEnvFile } from "../src/config.mjs";
import { runDecisionPipeline } from "../src/pipeline.mjs";

const PARALLEL = 5;

await loadEnvFile();
const config = getConfig({ ...process.env, DEMO_MODE: "false" });
const situations = JSON.parse(await readFile(new URL("situations.json", import.meta.url), "utf8"));
const runs = new Array(situations.length);
const queue = situations.entries();

await Promise.all(Array.from({ length: PARALLEL }, async () => {
  for (const [index, situation] of queue) runs[index] = await evaluate(situation);
}));

async function evaluate({ id, expected, text }) {
  const { candidates, decision, route, timing } = await runDecisionPipeline(text, config);
  const { total, review, ballots, byAction } = decision.votes;
  console.log(
    `${route.outcome === expected ? "ok  " : "MISS"} ${id.padEnd(16)} expected ${expected.padEnd(5)} got ${route.outcome.padEnd(5)}`,
    `lead ${byAction[decision.selectedId]}/${total} review ${review}/${total} ${timing.totalMs} ms | ${decision.selectedTitle}`,
  );
  return {
    id, expected, outcome: route.outcome, reasons: route.reasons, selectedId: decision.selectedId,
    candidates, votes: { total, byAction, review, ballots }, totalMs: timing.totalMs,
  };
}

const quotes = runs.flatMap((run) => run.candidates).filter((item) => item.fact).length;
const latencies = runs.map((run) => run.totalMs).sort((a, b) => a - b);
const summary = {
  date: new Date().toISOString().slice(0, 10),
  models: { generator: config.gemini.model, judge: config.gemini.voteModel },
  situations: runs.length,
  expectedRoutes: runs.filter((run) => run.outcome === run.expected).length,
  actionsWithExactQuote: `${quotes}/${runs.length * 3}`,
  medianMs: latencies[Math.floor(latencies.length / 2)],
};
await writeFile(new URL("results.json", import.meta.url), `${JSON.stringify({ summary, runs }, null, 2)}\n`);
console.log(summary);
