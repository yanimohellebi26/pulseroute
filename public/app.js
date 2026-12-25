import { EXAMPLES } from "./examples.js";
import { simulateDecision } from "./simulation.js";
import { drawTracks } from "./tracks.js";

const $ = (selector) => document.querySelector(selector);
const form = $("#decision-form");
const input = $("#scenario");
const button = $("#run-button");
const errorLine = $("#form-error");
const board = $("#board");
const routes = $("#routes");
const parts = { board, field: $("#field"), svg: $("#tracks"), routes };

const STAKE_WORDS = {
  money: "money", data: "data", access: "access or security", safety: "someone’s safety",
  person: "someone’s job or reputation", commitment: "a binding commitment", service: "a service customers rely on",
};
const narrow = matchMedia("(max-width: 600px)"); // there, routes not chosen fold to title and votes
const CLIENT_TIMEOUT_MS = 25_000;
let current = null; // the run on the board
let view = {}; // what drawTracks last drew, for redraws on resize

$("#examples").append(
  ...EXAMPLES.map(({ label, text }) => {
    const item = element("button", label);
    item.type = "button";
    item.addEventListener("click", () => {
      errorLine.textContent = "";
      input.value = text;
      show(simulateDecision(text), { animate: true });
    });
    return item;
  }),
);

input.value = EXAMPLES[0].text;
show(simulateDecision(EXAMPLES[0].text), { animate: true });

new ResizeObserver(() => drawTracks(parts, view)).observe(parts.field);
document.fonts.ready.then(() => drawTracks(parts, { ...view, animate: false }));

narrow.addEventListener("change", () => {
  if (!button.disabled) show(current);
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  decide(input.value).catch(() => {}); // decide() has already written the message
});

input.addEventListener("input", () => {
  board.classList.toggle("stale", input.value.trim() !== current.scenario);
});

async function decide(text) {
  if (button.disabled) throw new Error("A route is already being set");
  const scenario = String(text ?? "").trim();
  errorLine.textContent = "";
  if (scenario.length < 12) {
    errorLine.textContent = "Describe the situation in at least 12 characters.";
    throw new Error(errorLine.textContent);
  }

  const previous = current;
  input.value = scenario;
  showWaiting();
  try {
    show(await request(scenario), { animate: true });
    return current;
  } catch (error) {
    show(previous);
    board.classList.toggle("stale", scenario !== previous.scenario);
    errorLine.textContent = error.message;
    throw error;
  } finally {
    button.disabled = false;
    button.textContent = "Set the route";
  }
}

async function request(scenario) {
  let response;
  let payload;
  try {
    response = await fetch("api/decide", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scenario }),
      signal: AbortSignal.timeout(CLIENT_TIMEOUT_MS),
    });
    payload = await response.json();
  } catch {
    return simulateDecision(scenario); // static host, or no network
  }
  if (response.ok) return payload;
  if (response.status === 400 || response.status === 429) throw new Error(payload.error);
  return simulateDecision(scenario);
}

function showWaiting() {
  button.disabled = true;
  button.textContent = "Setting the route";
  board.classList.remove("stale");
  board.dataset.state = "waiting";
  routes.replaceChildren(...[1, 2, 3].map((number) => {
    const plate = element("li", "", "route");
    plate.append(element("h3", `Route ${number}`), element("p", "Waiting for an action"));
    return plate;
  }));
  $("#order-title").textContent = "Setting the route";
  $("#order-reason").textContent = "Three actions first, then eight votes. This usually takes 2 to 4 seconds.";
  $("#order-source").textContent = "";
  $("#ledger").hidden = true;
  draw({ waiting: true });
}

function show(run, { animate = false } = {}) {
  current = run;
  const { candidates, decision, route } = run;
  board.dataset.state = route.outcome;
  board.classList.remove("stale");
  routes.replaceChildren(...candidates.map((item, index) => plateFor(item, index, run)));

  const held = route.outcome === "hold";
  const number = candidates.findIndex((item) => item.id === decision.selectedId) + 1;
  $("#order-title").textContent = held
    ? `Route ${number} is stopped until a person approves it`
    : `Route ${number} is clear and can start`;
  $("#order-reason").textContent = reasonFor(run);
  $("#order-source").textContent = sourceOf(run);

  const { votes } = decision;
  $("#ledger").hidden = !votes;
  if (votes) {
    const numberOf = (id) => candidates.findIndex((item) => item.id === id) + 1;
    $("#ledger-title").textContent = votes.total === 8 ? "The eight votes" : `The ${votes.total} votes that came back, of 8`;
    $("#ballots").replaceChildren(...votes.ballots.map((ballot, index) => {
      const row = document.createElement("tr");
      const head = element("th", index + 1);
      head.scope = "row";
      row.append(
        head,
        element("td", ballot.order.map(numberOf).join(", ")),
        element("td", numberOf(ballot.choice)),
        element("td", ballot.stake === "none" ? "Nothing serious" : capital(STAKE_WORDS[ballot.stake])),
        element("td", ballot.needsPerson ? "Yes" : "No"),
        element("td", capital(ballot.urgency)),
      );
      return row;
    }));
  }
  $("#route-code").textContent = JSON.stringify(
    {
      action: decision.selectedId,
      outcome: route.outcome,
      reasons: route.reasons,
      ...(votes && { votes: { total: votes.total, ...votes.byAction, review: votes.review, at_stake: votes.total - votes.stakes.none } }),
    },
    null,
    2,
  );
  draw({ selected: number - 1, outcome: route.outcome, animate });
}

function plateFor(item, index, { decision, route }) {
  const isSelected = item.id === decision.selectedId;
  const plate = element("li", "", isSelected ? "route selected" : "route");
  const title = element("h3");
  const foldable = narrow.matches && !isSelected;
  const name = foldable ? title.appendChild(element("button", item.title)) : title;
  if (!foldable) title.textContent = item.title;
  name.prepend(element("span", `${index + 1} `, "number"));
  if (foldable) {
    plate.classList.add("folded");
    name.type = "button";
    name.setAttribute("aria-expanded", "false");
    name.addEventListener("click", () => {
      name.setAttribute("aria-expanded", String(!plate.classList.toggle("folded")));
    });
  }
  plate.append(title, element("p", item.action));
  if (item.fact) {
    const fact = element("p", "Based on ", "fact");
    fact.append(element("q", item.fact));
    plate.append(fact);
  }

  const { votes } = decision;
  const share = decision.alternatives?.[item.id];
  if (votes) {
    const count = votes.byAction[item.id];
    const tally = element("p", "", "tally");
    const lamps = element("span", "", "lamps");
    lamps.setAttribute("aria-hidden", "true");
    for (let i = 0; i < votes.total; i += 1) lamps.append(element("i", "", i < count ? "on" : ""));
    tally.append(lamps, element("strong", `${count} of ${votes.total} votes`));
    plate.append(tally);
  } else if (Number.isFinite(share)) {
    plate.append(element("p", `${Math.round(share * 100)}% probability`, "tally"));
  }
  if (isSelected) plate.setAttribute("aria-current", "true");
  if (isSelected && route.outcome === "hold") plate.classList.add("held");
  return plate;
}

function reasonFor({ decision, route, candidates }) {
  const { votes } = decision;
  if (route.reasons.includes("no_model")) {
    return "No model read this text, so the three actions are generic and a person has to choose.";
  }
  const sentences = [];
  if (votes) {
    const lead = votes.byAction[decision.selectedId];
    if (route.reasons.includes("split_vote")) {
      sentences.push(`The votes are split: the leading action has ${lead} of ${votes.total}, below the 60% the rule asks for.`);
    }
    if (route.reasons.includes("review_requested")) {
      sentences.push(`${votes.review} of ${votes.total} votes want a person to approve this action; the rule accepts 35% at most.`);
    }
    if (route.reasons.includes("serious_stakes")) {
      const [kind] = Object.entries(votes.stakes).filter(([name]) => name !== "none").reduce((best, entry) => (entry[1] > best[1] ? entry : best));
      sentences.push(`${votes.total - votes.stakes.none} of ${votes.total} votes see something serious at stake, mostly ${STAKE_WORDS[kind]}; the rule accepts 35% at most.`);
    }
    if (route.outcome === "clear") {
      sentences.push(`${lead} of ${votes.total} votes chose it, ${votes.review || "none"} asked for a person and ${votes.total - votes.stakes.none || "none"} saw anything serious at stake.`);
    }
    const [urgency, count] = Object.entries(votes.urgency).reduce((best, entry) => (entry[1] >= best[1] ? entry : best));
    sentences.push(`Urgency: ${urgency}, ${count} of ${votes.total} votes.`);
  } else {
    const percent = (value) => `${Math.round((value ?? 0) * 100)}%`;
    const chosen = candidates.find((item) => item.id === decision.selectedId);
    sentences.push(`“${chosen.title}” leads with ${percent(decision.selectedProbability)}; need for a person: ${percent(decision.humanReviewProbability)}; serious stakes: ${percent(decision.stakeProbability)}.`);
  }
  return sentences.join(" ");
}

function sourceOf(run) {
  if (run.mode === "simulation") {
    return run.modelFailed ? "The model did not answer in time. Try again in a moment." : "The model cannot be reached from here.";
  }
  const seconds = (run.timing.totalMs / 1000).toFixed(1);
  const by = `Actions by ${run.models.generator}, choice by ${run.models.judge}, ${seconds} s.`;
  if (run.mode !== "recorded") return `Live answer. ${by}`;
  const day = new Date(`${run.recordedOn}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const failed = run.modelFailed ? "The model did not answer, so this is a recorded run" : "Recorded run";
  return `${failed}, ${day}. ${by}`;
}

function draw(next) {
  drawTracks(parts, next);
  view = { ...next, animate: false };
}

function element(name, text = "", className = "") {
  const item = document.createElement(name);
  if (text !== "") item.textContent = text;
  if (className) item.className = className;
  return item;
}

function capital(word) {
  return word[0].toUpperCase() + word.slice(1);
}

// Lets a browser agent use the page through WebMCP, where it exists.
try {
  const registered = document.modelContext?.registerTool?.({
    name: "set_route",
    title: "Set the route",
    description: "Propose three actions for a situation, count eight model votes and show whether the chosen action is clear or waits for a person.",
    inputSchema: {
      type: "object",
      properties: { scenario: { type: "string", minLength: 12, maxLength: 2000, description: "The situation that needs a next action." } },
      required: ["scenario"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, untrustedContentHint: true },
    execute: async ({ scenario }) => {
      const { mode, decision, route } = await decide(scenario);
      return { mode, action: decision.selectedTitle, votes: decision.votes?.byAction ?? null, route };
    },
  });
  void Promise.resolve(registered).catch((error) => console.warn("WebMCP registration failed", error));
} catch (error) {
  console.warn("WebMCP registration failed", error);
}
