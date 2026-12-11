import { simulateDecision } from "./simulation.js";

const form = document.querySelector("#decision-form");
const scenarioInput = document.querySelector("#scenario");
const runButton = document.querySelector("#run-button");
const buttonLabel = document.querySelector("#button-label");
const errorElement = document.querySelector("#form-error");
const emptyState = document.querySelector("#empty-state");
const loadingState = document.querySelector("#loading-state");
const resultElement = document.querySelector("#result");
const status = document.querySelector("#status");
const statusLabel = document.querySelector("#status-label");

// "server": the Node backend answers /api/*. "static": the page is served by a plain
// static host (e.g. GitHub Pages), so decisions are simulated in the browser.
let backend = "server";
const statusReady = loadStatus();

for (const button of document.querySelectorAll("[data-example]")) {
  button.addEventListener("click", () => {
    scenarioInput.value = button.dataset.example;
    scenarioInput.focus();
  });
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    await decideScenario(scenarioInput.value);
  } catch {
    // The visible form error is set by decideScenario.
  }
});

async function decideScenario(scenario) {
  if (typeof scenario !== "string" || scenario.trim().length < 12) {
    throw new Error("Describe the situation in at least 12 characters");
  }

  scenarioInput.value = scenario.trim();
  setLoading(true);

  try {
    await statusReady;
    const payload = backend === "static"
      ? simulateDecision(scenarioInput.value)
      : await requestDecision(scenarioInput.value);

    await minimumDelay(backend === "static" ? 600 : 220);
    renderResult(payload);
    return {
      mode: payload.mode,
      selectedAction: payload.decision.selectedTitle,
      selectedProbability: payload.decision.selectedProbability,
      humanReviewProbability: payload.decision.humanReviewProbability,
      urgencyScore: payload.decision.urgencyScore,
      totalLatencyMs: payload.timing.totalMs,
    };
  } catch (error) {
    errorElement.textContent = error.message;
    emptyState.classList.remove("hidden");
    throw error;
  } finally {
    setLoading(false);
  }
}

async function requestDecision(scenario) {
  const response = await fetch("api/decide", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ scenario }),
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.detail || payload.error || "Decision failed");
  return payload;
}

async function loadStatus() {
  try {
    const response = await fetch("api/status", { headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error(`Status ${response.status}`);
    const payload = await response.json();
    status.className = `status ${payload.mode}`;
    statusLabel.textContent = payload.mode === "live" ? "Live APIs ready" : "Simulation ready";
  } catch {
    // No backend behind this page: keep the demo usable with in-browser sample decisions.
    backend = "static";
    status.className = "status simulation";
    statusLabel.textContent = "Static demo · simulated";
    status.title = "No server and no API key: decisions are fixed sample values computed in your browser.";
  }
}

function setLoading(isLoading) {
  runButton.disabled = isLoading;
  buttonLabel.textContent = isLoading ? "Running pipeline…" : "Generate & decide";
  errorElement.textContent = "";
  loadingState.classList.toggle("hidden", !isLoading);
  if (isLoading) {
    emptyState.classList.add("hidden");
    resultElement.classList.add("hidden");
  }
}

function renderResult(payload) {
  const { decision, candidates, timing } = payload;
  const probability = clamp(decision.selectedProbability ?? 0);
  const review = clamp(decision.humanReviewProbability ?? 0);
  const urgency = clamp((decision.urgencyScore ?? 0) / 2);

  document.querySelector("#selected-title").textContent = decision.selectedTitle;
  document.querySelector("#selected-probability").textContent = asPercent(probability);
  document.querySelector("#confidence-ring").style.setProperty("--selection", `${probability * 100}%`);

  const candidateContainer = document.querySelector("#candidates");
  candidateContainer.replaceChildren(
    ...candidates.map((candidate, index) => {
      const row = document.createElement("div");
      row.className = `candidate ${candidate.id === decision.selectedId ? "selected" : ""}`;

      const indexElement = document.createElement("span");
      indexElement.className = "candidate-index";
      indexElement.textContent = String(index + 1).padStart(2, "0");

      const copy = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = candidate.title;
      const action = document.createElement("p");
      action.textContent = candidate.action;
      copy.append(title, action);

      const score = document.createElement("b");
      score.textContent = asPercent(decision.alternatives?.[candidate.id] ?? 0);
      row.append(indexElement, copy, score);
      return row;
    }),
  );

  document.querySelector("#review-value").textContent = asPercent(review);
  document.querySelector("#review-meter").style.width = `${review * 100}%`;
  document.querySelector("#urgency-value").textContent = urgencyLabel(decision.urgencyScore);
  document.querySelector("#urgency-meter").style.width = `${urgency * 100}%`;
  document.querySelector("#timing-value").textContent = `${timing.totalMs} ms`;
  // Simulated latencies are fixed examples: label them instead of showing a fake breakdown.
  document.querySelector("#timing-detail").textContent = payload.mode === "simulation"
    ? "sample values"
    : `C ${timing.cerebrasMs} / J ${timing.jevMs}`;

  const needsReview = review >= 0.5;
  document.querySelector("#route-label").textContent = needsReview
    ? "Queue for human approval"
    : "Ready for reversible execution";
  document.querySelector("#route-code").textContent = needsReview
    ? `if (review >= .50) queue("${decision.selectedId}")`
    : `execute("${decision.selectedId}", { reversible: true })`;

  emptyState.classList.add("hidden");
  resultElement.classList.remove("hidden");
}

function asPercent(value) {
  return `${Math.round(clamp(value) * 100)}%`;
}

function urgencyLabel(score) {
  if (!Number.isFinite(score)) return "Unknown";
  if (score >= 1.5) return "High";
  if (score >= 0.65) return "Medium";
  return "Low";
}

function clamp(value) {
  return Math.max(0, Math.min(1, Number(value) || 0));
}

function minimumDelay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

registerWebMcpTool();

function registerWebMcpTool() {
  const context = document.modelContext;
  if (!context?.registerTool) return;

  try {
    void Promise.resolve(context.registerTool({
      name: "run_decision_pipeline",
      title: "Run decision pipeline",
      description:
        "Generate three candidate actions for a situation, evaluate them, and update the visible PulseRoute decision trace.",
      inputSchema: {
        type: "object",
        properties: {
          scenario: {
            type: "string",
            minLength: 12,
            maxLength: 2000,
            description: "The current situation that needs a next action.",
          },
        },
        required: ["scenario"],
        additionalProperties: false,
      },
      annotations: {
        readOnlyHint: false,
        untrustedContentHint: false,
      },
      async execute(input) {
        if (!input || typeof input !== "object") throw new Error("Input must be an object");
        return await decideScenario(input.scenario);
      },
    })).catch((error) => console.warn("WebMCP registration failed", error));
  } catch (error) {
    console.warn("WebMCP registration failed", error);
  }
}
