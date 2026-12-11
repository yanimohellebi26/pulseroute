import { generateCandidates } from "./providers/cerebras.mjs";
import { evaluateCandidates } from "./providers/jev.mjs";
import { simulateDecision } from "../public/simulation.js";

export async function runDecisionPipeline(scenario, config, dependencies = {}) {
  const cleanScenario = validateScenario(scenario);
  const startedAt = performance.now();

  if (config.simulation) {
    return simulateDecision(cleanScenario, startedAt);
  }

  const generate = dependencies.generateCandidates || generateCandidates;
  const evaluate = dependencies.evaluateCandidates || evaluateCandidates;

  const generation = await generate(cleanScenario, {
    apiKey: config.cerebrasApiKey,
    model: config.cerebrasModel,
  });
  const evaluation = await evaluate(cleanScenario, generation.candidates, {
    apiKey: config.backboardApiKey,
    model: config.jevModel,
  });

  return {
    id: crypto.randomUUID(),
    mode: "live",
    scenario: cleanScenario,
    candidates: generation.candidates,
    decision: evaluation.decision,
    timing: {
      cerebrasMs: generation.latencyMs,
      jevMs: evaluation.latencyMs,
      totalMs: Math.round(performance.now() - startedAt),
    },
    models: {
      generator: generation.model,
      judge: evaluation.decision.model,
    },
  };
}

export function validateScenario(value) {
  if (typeof value !== "string") throw new Error("A situation is required");
  const scenario = value.trim();
  if (scenario.length < 12) throw new Error("Describe the situation in at least 12 characters");
  if (scenario.length > 2_000) throw new Error("Keep the situation under 2,000 characters");
  return scenario;
}
