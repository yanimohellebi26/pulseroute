import { LimitReached } from "./limits.mjs";
import { InputError, runDecisionPipeline, validateScenario } from "./pipeline.mjs";
import { simulateDecision } from "../public/simulation.js";

// POST /api/decide, shared by the local server and the hosted function.
export async function handleDecide({ body, visitor }, { config, hit, dependencies }) {
  let scenario;
  try {
    scenario = validateScenario(body?.scenario);
    if (!config.simulation) hit(visitor);
  } catch (error) {
    if (error instanceof InputError) return { status: 400, payload: { error: error.message } };
    if (error instanceof LimitReached) {
      return { status: 429, headers: { "Retry-After": String(error.retryAfter) }, payload: { error: error.message } };
    }
    throw error;
  }

  try {
    return { status: 200, payload: await runDecisionPipeline(scenario, config, dependencies) };
  } catch (error) {
    // The model did not answer: say so and hold for a person instead of failing.
    console.error("Pipeline failed, answering without a model:", error.message, error.cause?.message ?? "");
    return { status: 200, payload: { ...simulateDecision(scenario), modelFailed: true } };
  }
}
