const BACKBOARD_URL = "https://app.backboard.io/api/threads/messages";

export async function evaluateCandidates(
  scenario,
  candidates,
  { apiKey, model = "jev-latest", signal, fetchImpl = fetch } = {},
) {
  const startedAt = performance.now();
  const criteria = Object.fromEntries(
    candidates.map((candidate) => [
      candidate.id,
      `${candidate.title}: ${candidate.action}`,
    ]),
  );

  const response = await fetchImpl(BACKBOARD_URL, {
    method: "POST",
    headers: {
      "X-API-Key": apiKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      content: "Evaluate the proposed actions for this situation and return typed decisions.",
      llm_provider: "typesafe",
      model_name: model,
      stream: false,
      system_one: {
        state: { scenario, candidates },
        questions: {
          best_action: {
            type: "choice",
            instructions:
              "Which candidate is the best immediate next action, balancing usefulness, safety, speed, and reversibility?",
            criteria,
          },
          human_review: {
            type: "noul",
            instructions:
              "Should a human review or approve the selected action before it is executed?",
            criteria: {
              true: "The action is high-impact, irreversible, sensitive, or uncertain enough to require human approval",
              false: "The action is low-risk and reversible enough to proceed without approval",
            },
          },
          serious_stakes: {
            type: "noul",
            instructions: "Whichever action is chosen, is something serious at stake in the situation itself?",
            criteria: {
              true: "Handled wrongly, it could cost money, data, access, someone's safety, job or reputation, or a binding commitment",
              false: "The worst outcome is a small delay or something easily put right",
            },
          },
          urgency: {
            type: "score",
            instructions: "How urgently does this situation require action?",
            criteria: [
              "Low: can wait without meaningful harm",
              "Medium: should be handled soon",
              "High: immediate attention is justified",
            ],
          },
        },
      },
    }),
    signal,
  });

  if (!response.ok) {
    throw await providerError("Jev / Backboard", response);
  }

  const payload = await response.json();
  const systemOne = payload.system_one || payload.systemOne;
  if (!systemOne?.answers) {
    throw new Error("Jev returned no System One answers");
  }

  return {
    decision: normalizeDecision(systemOne.answers, candidates, systemOne.model || model),
    latencyMs: Math.round(performance.now() - startedAt),
    usage: systemOne.usage || null,
    threadId: payload.thread_id || payload.threadId || null,
  };
}

export function normalizeDecision(answers, candidates, model) {
  const selectedId = answers.best_action?.choice;
  const selected = candidates.find((candidate) => candidate.id === selectedId);
  if (!selected) throw new Error("Jev selected an unknown candidate");

  const probabilities = answers.best_action?.probabilities || {};
  return {
    selectedId,
    selectedTitle: selected.title,
    selectedProbability: numberOrNull(probabilities[selectedId]),
    alternatives: probabilities,
    confidence: numberOrNull(answers.best_action?.confidence),
    humanReviewProbability: numberOrNull(answers.human_review?.noul),
    stakeProbability: numberOrNull(answers.serious_stakes?.noul),
    urgencyScore: numberOrNull(answers.urgency?.score),
    urgencyLegend: answers.urgency?.legend || null,
    urgencyProbabilities: answers.urgency?.probabilities || null,
    model,
  };
}

function numberOrNull(value) {
  return Number.isFinite(value) ? value : null;
}

async function providerError(provider, response) {
  const text = await response.text();
  const detail = text.slice(0, 400) || response.statusText;
  const error = new Error(`${provider} error ${response.status}: ${detail}`);
  error.status = response.status;
  return error;
}
