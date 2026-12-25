import * as cerebras from "./providers/cerebras.mjs";
import * as gemini from "./providers/gemini.mjs";
import * as jev from "./providers/jev.mjs";
import { decideRoute } from "../public/routing.js";
import { simulateDecision } from "../public/simulation.js";

export const DEADLINE_MS = 20_000;

export class InputError extends Error {}

export async function runDecisionPipeline(scenario, config, dependencies = {}) {
  const cleanScenario = validateScenario(scenario);
  if (config.simulation) return simulateDecision(cleanScenario);

  const startedAt = performance.now();
  const stages = providerStages(config);
  const generate = dependencies.generateCandidates || stages.generate;
  const evaluate = dependencies.evaluateCandidates || stages.evaluate;

  // One deadline for the whole run, not one per call.
  const signal = AbortSignal.timeout(DEADLINE_MS);
  const generation = await generate(cleanScenario, { ...stages.generateOptions, signal });
  const evaluation = await evaluate(cleanScenario, generation.candidates, { ...stages.evaluateOptions, signal });
  const { decision } = evaluation;

  return {
    mode: "live",
    scenario: cleanScenario,
    candidates: generation.candidates,
    decision,
    route: decideRoute({
      leadShare: decision.selectedProbability,
      reviewShare: decision.humanReviewProbability,
      stakeShare: decision.stakeProbability,
    }),
    timing: {
      generatorMs: generation.latencyMs,
      judgeMs: evaluation.latencyMs,
      totalMs: Math.round(performance.now() - startedAt),
    },
    models: { generator: generation.model, judge: decision.model },
  };
}

function providerStages(config) {
  if (config.provider === "cerebras") {
    return {
      generate: cerebras.generateCandidates,
      evaluate: jev.evaluateCandidates,
      generateOptions: { apiKey: config.cerebrasApiKey, model: config.cerebrasModel },
      evaluateOptions: { apiKey: config.backboardApiKey, model: config.jevModel },
    };
  }
  return {
    generate: gemini.generateCandidates,
    evaluate: gemini.evaluateCandidates,
    generateOptions: config.gemini,
    evaluateOptions: config.gemini,
  };
}

export function validateScenario(value) {
  if (typeof value !== "string") throw new InputError("A situation is required");
  const scenario = value.trim();
  if (scenario.length < 12) throw new InputError("Describe the situation in at least 12 characters");
  if (scenario.length > 2_000) throw new InputError("Keep the situation under 2,000 characters");
  return scenario;
}
