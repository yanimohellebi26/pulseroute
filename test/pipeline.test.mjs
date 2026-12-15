import test from "node:test";
import assert from "node:assert/strict";
import { getConfig } from "../src/config.mjs";
import { runDecisionPipeline, validateScenario } from "../src/pipeline.mjs";
import { parseCandidates } from "../src/providers/cerebras.mjs";
import { normalizeDecision } from "../src/providers/jev.mjs";
import { simulateDecision } from "../public/simulation.js";

test("auto mode falls back to simulation without keys", () => {
  const config = getConfig({ DEMO_MODE: "auto" });
  assert.equal(config.simulation, true);
  assert.equal(config.keysReady, false);
});

test("scenario validation rejects tiny prompts", () => {
  assert.throws(() => validateScenario("too short"), /at least 12/);
});

test("Cerebras JSON candidates are normalized", () => {
  const candidates = parseCandidates(JSON.stringify({
    candidates: [
      { title: "A", action: "Do A", rationale: "Why A" },
      { title: "B", action: "Do B", rationale: "Why B" },
      { title: "C", action: "Do C", rationale: "Why C" },
    ],
  }));
  assert.equal(candidates.length, 3);
  assert.equal(candidates[1].id, "action_2");
});

test("Jev decisions select a known candidate", () => {
  const candidates = [
    { id: "action_1", title: "A" },
    { id: "action_2", title: "B" },
  ];
  const decision = normalizeDecision({
    best_action: {
      choice: "action_2",
      probabilities: { action_1: 0.2, action_2: 0.8 },
      confidence: 0.7,
    },
    human_review: { noul: 0.4 },
    urgency: { score: 1.2, legend: { 0: "Low", 1: "Medium", 2: "High" } },
  }, candidates, "jev-test");
  assert.equal(decision.selectedTitle, "B");
  assert.equal(decision.selectedProbability, 0.8);
});

test("browser simulation module picks the safe action for urgent signals", () => {
  const urgent = simulateDecision("Payment outage across the EU since 09:00.");
  const calm = simulateDecision("A prospect asks for a custom feature next quarter.");
  assert.equal(urgent.mode, "simulation");
  assert.equal(urgent.decision.selectedId, "action_1");
  assert.equal(calm.decision.selectedId, "action_2");
  for (const result of [urgent, calm]) {
    const total = Object.values(result.decision.alternatives).reduce((sum, value) => sum + value, 0);
    assert.ok(Math.abs(total - 1) < 1e-9, "alternative probabilities sum to 1");
  }
});

test("simulation pipeline is demo-ready", async () => {
  const result = await runDecisionPipeline(
    "Checkout is down for customers in Paris.",
    { simulation: true },
  );
  assert.equal(result.mode, "simulation");
  assert.equal(result.candidates.length, 3);
  assert.equal(result.decision.selectedId, "action_1");
});
