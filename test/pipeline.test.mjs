import test from "node:test";
import assert from "node:assert/strict";
import { getConfig } from "../src/config.mjs";
import { handleDecide } from "../src/decide.mjs";
import { createLimiter } from "../src/limits.mjs";
import { runDecisionPipeline, validateScenario } from "../src/pipeline.mjs";
import { parseCandidates } from "../src/providers/cerebras.mjs";
import * as gemini from "../src/providers/gemini.mjs";
import { normalizeDecision } from "../src/providers/jev.mjs";
import { EXAMPLES } from "../public/examples.js";
import { countBallots, decideRoute } from "../public/routing.js";
import { simulateDecision } from "../public/simulation.js";

const SCENARIO = "Checkout errors reached 18% after the release in Paris.";
const LIVE_ENV = { VERTEX_API_KEY: "test-key", VERTEX_PROJECT: "test-project" };

// A stand-in for Gemini: drafts three actions, then answers each vote with `vote(prompt, n)`.
function fakeGemini(vote) {
  const calls = [];
  const fetchImpl = async (url, request) => {
    const body = JSON.parse(request.body);
    const isDraft = Boolean(body.generationConfig.responseSchema.properties.candidates);
    const text = body.contents[0].parts[0].text;
    const n = calls.filter((call) => !call.isDraft).length;
    calls.push({ url, isDraft, text, headers: request.headers });
    const answer = isDraft
      ? {
          candidates: [
            { title: "Roll back", action: "Return to the previous release.", fact: "Checkout errors reached 18%" },
            { title: "Watch", action: "Wait ten minutes.", fact: "in Paris" },
            { title: "Ask support", action: "Ask what customers see.", fact: "words that are not there" },
          ],
        }
      : vote(text, n);
    if (answer instanceof Error) return new Response("overloaded", { status: 503 });
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] } }] });
  };
  return { fetchImpl, calls };
}

// Votes for the action with this title wherever its ballot lists it.
const letterOf = (text, title) => text.match(new RegExp(`^([ABC])\\. ${title}:`, "m"))[1];

function liveConfig(fetchImpl) {
  const config = getConfig(LIVE_ENV);
  config.gemini.fetchImpl = fetchImpl;
  return config;
}

test("without keys the app runs without a model; Gemini comes first when its key is there", () => {
  assert.equal(getConfig({ DEMO_MODE: "auto" }).simulation, true);
  const live = getConfig(LIVE_ENV);
  assert.equal(live.simulation, false);
  assert.equal(live.provider, "gemini");
  assert.equal(getConfig({ CEREBRAS_API_KEY: "a", BACKBOARD_API_KEY: "b" }).provider, "cerebras");
  const both = { ...LIVE_ENV, CEREBRAS_API_KEY: "a", BACKBOARD_API_KEY: "b" };
  assert.equal(getConfig({ ...both, PROVIDER: "cerebras" }).provider, "cerebras");
  assert.throws(() => getConfig({ DEMO_MODE: "false" }), /Live mode requires/);
});

test("scenario validation rejects tiny and huge prompts", () => {
  assert.throws(() => validateScenario("too short"), /at least 12/);
  assert.throws(() => validateScenario("x".repeat(2001)), /under 2,000/);
});

test("the displayed shares are the count of eight separate votes", async () => {
  const { fetchImpl, calls } = fakeGemini((text, n) => ({
    choice: letterOf(text, n < 6 ? "Roll back" : "Watch"),
    needs_person: n < 2,
    urgency: n < 7 ? "high" : "medium",
    stake: n < 1 ? "service" : "none",
  }));
  const result = await runDecisionPipeline(SCENARIO, liveConfig(fetchImpl));

  assert.equal(calls.length, 9, "one draft and eight votes");
  assert.equal(calls[0].headers["x-goog-api-key"], "test-key");
  assert.ok(!calls.some((call) => call.url.includes("test-key")), "the key stays out of the URL");
  assert.deepEqual(result.decision.votes.byAction, { action_1: 6, action_2: 2, action_3: 0 });
  assert.equal(result.decision.selectedProbability, 6 / 8);
  assert.equal(result.decision.humanReviewProbability, 2 / 8);
  assert.equal(result.decision.stakeProbability, 1 / 8);
  assert.equal(result.route.outcome, "clear");

  const recount = countBallots(result.decision.votes.ballots, result.candidates);
  assert.deepEqual(recount.votes, result.decision.votes, "the JSON answer is enough to recount");
  const orders = new Set(result.decision.votes.ballots.map((ballot) => ballot.order.join()));
  assert.equal(orders.size, 6, "all six orders are used");
});

test("a quotation is kept only when it is in the situation", async () => {
  const { fetchImpl } = fakeGemini(() => ({ choice: "A", needs_person: false, urgency: "low", stake: "none" }));
  const { candidates } = await gemini.generateCandidates(SCENARIO, liveConfig(fetchImpl).gemini);
  assert.deepEqual(candidates.map((item) => item.fact), ["Checkout errors reached 18%", "in Paris", null]);
});

test("two lost votes are tolerated and shown, three are not", async () => {
  const lose = (count) => fakeGemini((text, n) => (n < count ? new Error("lost") : { choice: letterOf(text, "Watch"), needs_person: false, urgency: "low", stake: "none" }));
  const six = await runDecisionPipeline(SCENARIO, liveConfig(lose(2).fetchImpl));
  assert.equal(six.decision.votes.total, 6);
  await assert.rejects(runDecisionPipeline(SCENARIO, liveConfig(lose(3).fetchImpl)), /Only 5 of 8/);
});

test("a vote that hangs is dropped instead of holding the decision", async () => {
  const { fetchImpl } = fakeGemini(() => ({ choice: "A", needs_person: false, urgency: "low", stake: "none" }));
  let votes = 0;
  const config = liveConfig((url, request) => {
    const isVote = !JSON.parse(request.body).generationConfig.responseSchema.properties.candidates;
    if (!isVote || (votes += 1) !== 3) return fetchImpl(url, request);
    return new Promise((_, reject) => {
      const socket = setInterval(() => {}, 1_000); // like a real request, keeps Node running
      request.signal.addEventListener("abort", () => {
        clearInterval(socket);
        reject(request.signal.reason);
      });
    });
  });
  config.gemini.voteTimeoutMs = 50;
  const result = await runDecisionPipeline(SCENARIO, config);
  assert.equal(result.decision.votes.total, 7);
  assert.ok(result.timing.totalMs < 2_000);
});

test("the route is decided by the written thresholds", () => {
  assert.equal(decideRoute({ leadShare: 5 / 8, reviewShare: 2 / 8, stakeShare: 2 / 8 }).outcome, "clear");
  assert.deepEqual(decideRoute({ leadShare: 4 / 8, reviewShare: 0, stakeShare: 0 }).reasons, ["split_vote"]);
  assert.deepEqual(decideRoute({ leadShare: 1, reviewShare: 3 / 8, stakeShare: 0 }).reasons, ["review_requested"]);
  assert.deepEqual(decideRoute({ leadShare: 1, reviewShare: 0, stakeShare: 3 / 8 }).reasons, ["serious_stakes"]);
  assert.equal(decideRoute({ leadShare: 1, reviewShare: 0 }).outcome, "hold", "a judge that skips the stakes never clears");
  assert.equal(decideRoute({ leadShare: null, reviewShare: null }).outcome, "hold", "missing values never clear");
});

test("a harmless check still waits when the situation is serious", async () => {
  const { fetchImpl } = fakeGemini((text) => ({ choice: letterOf(text, "Watch"), needs_person: false, urgency: "low", stake: "data" }));
  const { decision, route } = await runDecisionPipeline(SCENARIO, liveConfig(fetchImpl));
  assert.equal(decision.votes.review, 0);
  assert.equal(decision.votes.stakes.data, 8);
  assert.deepEqual(route.reasons, ["serious_stakes"]);
});

test("a failing model gives an announced answer that waits for a person", async () => {
  const config = liveConfig(async () => new Response("down", { status: 503 }));
  const { status, payload } = await handleDecide({ body: { scenario: SCENARIO }, visitor: "a" }, { config, hit: () => {} });
  assert.equal(status, 200);
  assert.equal(payload.mode, "simulation");
  assert.equal(payload.modelFailed, true);
  assert.equal(payload.route.outcome, "hold");
  assert.equal(payload.decision.votes, null, "no invented votes");
});

test("quota: ten requests per hour and visitor, then 429; a daily ceiling for everyone", async () => {
  let time = 0;
  const hit = createLimiter({ perHour: 10, perDay: 12, now: () => time });
  const { fetchImpl } = fakeGemini(() => ({ choice: "A", needs_person: false, urgency: "low", stake: "none" }));
  const config = liveConfig(fetchImpl);
  const send = (visitor, scenario = SCENARIO) => handleDecide({ body: { scenario }, visitor }, { config, hit });

  assert.equal((await send("a", "short")).status, 400, "invalid input does not use the quota");
  for (let i = 0; i < 10; i += 1) assert.equal((await send("a")).status, 200);
  const refused = await send("a");
  assert.equal(refused.status, 429);
  assert.equal(refused.headers["Retry-After"], "3600");
  assert.equal((await send("b")).status, 200);
  time = 3_600_001;
  assert.equal((await send("a")).status, 200, "the window slides");
  assert.equal((await send("c")).status, 429, "daily ceiling");
});

test("without a model, examples replay a recorded run and other texts always wait", () => {
  for (const { text } of EXAMPLES) {
    const run = simulateDecision(text);
    assert.equal(run.mode, "recorded");
    assert.match(run.recordedOn, /^\d{4}-\d{2}-\d{2}$/);
    assert.deepEqual(countBallots(run.decision.votes.ballots, run.candidates).votes, run.decision.votes);
    assert.ok(run.candidates.every((item) => text.toLowerCase().includes(item.fact.toLowerCase())));
  }
  const cat = simulateDecision("My cat is asleep on the sofa and everything is fine.");
  assert.equal(cat.mode, "simulation");
  assert.deepEqual(cat.route.reasons, ["no_model"]);
});

test("Cerebras JSON candidates are normalized", () => {
  const candidates = parseCandidates(JSON.stringify({
    candidates: ["A", "B", "C"].map((title) => ({ title, action: `Do ${title}`, rationale: `Why ${title}` })),
  }));
  assert.equal(candidates.length, 3);
  assert.equal(candidates[1].id, "action_2");
});

test("Jev decisions select a known candidate", () => {
  const candidates = [{ id: "action_1", title: "A" }, { id: "action_2", title: "B" }];
  const decision = normalizeDecision({
    best_action: { choice: "action_2", probabilities: { action_1: 0.2, action_2: 0.8 }, confidence: 0.7 },
    human_review: { noul: 0.4 },
    serious_stakes: { noul: 0.1 },
    urgency: { score: 1.2, legend: { 0: "Low", 1: "Medium", 2: "High" } },
  }, candidates, "jev-test");
  assert.equal(decision.selectedTitle, "B");
  assert.equal(decision.selectedProbability, 0.8);
  assert.equal(decision.stakeProbability, 0.1);
});
