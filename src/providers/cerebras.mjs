const CEREBRAS_URL = "https://api.cerebras.ai/v1/chat/completions";

export async function generateCandidates(
  scenario,
  { apiKey, model = "qwen-3.8-27b", fetchImpl = fetch } = {},
) {
  const startedAt = performance.now();
  const response = await fetchImpl(CEREBRAS_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      temperature: 0.35,
      max_completion_tokens: 650,
      messages: [
        {
          role: "system",
          content:
            "You are a real-time operations copilot. Produce exactly 3 meaningfully different actions. Return only valid JSON with this shape: {\"candidates\":[{\"title\":\"short title\",\"action\":\"specific next action\",\"rationale\":\"one sentence\"}]}. No markdown.",
        },
        {
          role: "user",
          content: `Situation:\n${scenario}`,
        },
      ],
    }),
    signal: AbortSignal.timeout(25_000),
  });

  if (!response.ok) {
    throw await providerError("Cerebras", response);
  }

  const payload = await response.json();
  const content = payload?.choices?.[0]?.message?.content;
  const candidates = parseCandidates(content);

  return {
    candidates,
    model: payload.model || model,
    latencyMs: Math.round(performance.now() - startedAt),
    usage: payload.usage || null,
  };
}

export function parseCandidates(content) {
  if (typeof content !== "string") {
    throw new Error("Cerebras returned no text content");
  }

  const fenced = content.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1];
  const objectText = content.match(/\{[\s\S]*\}/)?.[0];
  const parsed = JSON.parse(fenced || objectText || content);
  const candidates = parsed.candidates;

  if (!Array.isArray(candidates) || candidates.length !== 3) {
    throw new Error("Cerebras must return exactly three candidates");
  }

  return candidates.map((candidate, index) => {
    for (const field of ["title", "action", "rationale"]) {
      if (typeof candidate?.[field] !== "string" || !candidate[field].trim()) {
        throw new Error(`Candidate ${index + 1} is missing ${field}`);
      }
    }

    return {
      id: `action_${index + 1}`,
      title: candidate.title.trim().slice(0, 100),
      action: candidate.action.trim().slice(0, 500),
      rationale: candidate.rationale.trim().slice(0, 500),
    };
  });
}

async function providerError(provider, response) {
  const text = await response.text();
  const detail = text.slice(0, 400) || response.statusText;
  const error = new Error(`${provider} error ${response.status}: ${detail}`);
  error.status = response.status;
  return error;
}
