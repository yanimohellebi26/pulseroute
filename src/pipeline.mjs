import { generateCandidates } from "./providers/cerebras.mjs";
import { evaluateCandidates } from "./providers/jev.mjs";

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

function simulateDecision(scenario, startedAt) {
  const candidates = [
    {
      id: "action_1",
      title: "Stabilize first",
      action: "Pause the risky workflow, preserve the current state, and assign one owner to coordinate the response.",
      rationale: "This limits downside while creating a clear point of coordination.",
    },
    {
      id: "action_2",
      title: "Run a narrow probe",
      action: "Test the leading hypothesis on a small, reversible sample and watch the result for five minutes.",
      rationale: "A bounded experiment produces evidence quickly without committing the full system.",
    },
    {
      id: "action_3",
      title: "Escalate immediately",
      action: "Notify the responsible lead with the facts, impact estimate, and a request for an explicit go/no-go decision.",
      rationale: "Human approval is appropriate when impact or uncertainty crosses the safety threshold.",
    },
  ];
  const urgent = /down|outage|security|urgent|fraud|medical|danger|incident|bloqu|panne/i.test(scenario);
  const selectedId = urgent ? "action_1" : "action_2";

  return {
    id: crypto.randomUUID(),
    mode: "simulation",
    scenario,
    candidates,
    decision: {
      selectedId,
      selectedTitle: candidates.find((item) => item.id === selectedId).title,
      selectedProbability: urgent ? 0.82 : 0.76,
      alternatives: urgent
        ? { action_1: 0.82, action_2: 0.12, action_3: 0.06 }
        : { action_1: 0.14, action_2: 0.76, action_3: 0.1 },
      confidence: urgent ? 0.74 : 0.67,
      humanReviewProbability: urgent ? 0.71 : 0.28,
      urgencyScore: urgent ? 1.82 : 0.91,
      urgencyLegend: {
        0: "Low: can wait without meaningful harm",
        1: "Medium: should be handled soon",
        2: "High: immediate attention is justified",
      },
      urgencyProbabilities: urgent
        ? { 0: 0.02, 1: 0.14, 2: 0.84 }
        : { 0: 0.25, 1: 0.64, 2: 0.11 },
      model: "jev-simulation",
    },
    timing: {
      cerebrasMs: 42,
      jevMs: 58,
      totalMs: Math.max(104, Math.round(performance.now() - startedAt)),
    },
    models: {
      generator: "cerebras-simulation",
      judge: "jev-simulation",
    },
  };
}
