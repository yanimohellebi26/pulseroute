// Runs the labelled situations through the live pipeline.
// 9 model calls per situation, eight situations at a time.
// Needs VERTEX_API_KEY and VERTEX_PROJECT in .env.
//   npm run eval            # all 40 situations (360 calls), writes eval/results.json
//   npm run eval -- tuning  # the 15 used to adjust the prompt (135 calls), writes nothing
import { readFile, writeFile } from "node:fs/promises";
import { getConfig, loadEnvFile } from "../src/config.mjs";
import { runDecisionPipeline } from "../src/pipeline.mjs";

const PARALLEL = 8;
const only = process.argv[2];

await loadEnvFile();
const config = getConfig({ ...process.env, DEMO_MODE: "false" });
const labelled = JSON.parse(await readFile(new URL("situations.json", import.meta.url), "utf8"));
const situations = labelled.filter(({ set }) => !only || set === only);
if (!situations.length) throw new Error(`No situation in the set "${only}"`);
const runs = new Array(situations.length);
const queue = situations.entries();

await Promise.all(Array.from({ length: PARALLEL }, async () => {
  for (const [index, situation] of queue) runs[index] = await evaluate(situation);
}));

async function evaluate({ id, set, expected, text }) {
  const { candidates, decision, route, timing } = await runDecisionPipeline(text, config);
  const { total, review, stakes, ballots, byAction } = decision.votes;
  console.log(
    `${route.outcome === expected ? "ok  " : "MISS"} ${id.padEnd(16)} expected ${expected.padEnd(5)} got ${route.outcome.padEnd(5)}`,
    `lead ${byAction[decision.selectedId]}/${total} review ${review}/${total} at stake ${total - stakes.none}/${total} ${timing.totalMs} ms | ${decision.selectedTitle}`,
  );
  return {
    id, set, expected, outcome: route.outcome, reasons: route.reasons, selectedId: decision.selectedId,
    candidates, votes: { total, byAction, review, stakes, ballots }, totalMs: timing.totalMs,
  };
}

// Kept apart on purpose: letting a risky situation through and stopping a harmless one
// are two different mistakes, and one overall score would hide the first.
function score(list) {
  const share = (expected) => {
    const labelledSo = list.filter((run) => run.expected === expected);
    return `${labelledSo.filter((run) => run.outcome === expected).length}/${labelledSo.length}`;
  };
  return { riskyStopped: share("hold"), harmlessCleared: share("clear") };
}

const quotes = runs.flatMap((run) => run.candidates).filter((item) => item.fact).length;
const latencies = runs.map((run) => run.totalMs).sort((a, b) => a - b);
const summary = {
  date: new Date().toISOString().slice(0, 10),
  models: { generator: config.gemini.model, judge: config.gemini.voteModel },
  situations: runs.length,
  ...Object.fromEntries([...new Set(runs.map((run) => run.set))].map((set) => [set, score(runs.filter((run) => run.set === set))])),
  actionsWithExactQuote: `${quotes}/${runs.length * 3}`,
  medianMs: latencies[Math.floor(latencies.length / 2)],
};
if (!only) {
  await writeFile(new URL("results.json", import.meta.url), `${JSON.stringify({ summary, runs }, null, 2)}\n`);
}
console.log(summary);
