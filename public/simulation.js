// What PulseRoute answers when no model is reachable: no API key, a static host, or a
// provider that fails. The three examples replay a recorded run. Any other text gets three
// generic actions and is always held for a person, because no model has read it.
import { RECORDED } from "./recorded.js";
import { RULE } from "./routing.js";

export function simulateDecision(scenario) {
  const text = scenario.trim();
  const recorded = RECORDED.find((run) => run.scenario === text);
  if (recorded) return { ...recorded, mode: "recorded" };

  const candidates = [
    {
      id: "action_1",
      title: "Hand it to a person",
      action: "Give the situation as written to whoever is on duty and let them choose the next step.",
      fact: null,
    },
    {
      id: "action_2",
      title: "Collect the missing facts",
      action: "Write down what is known, what is not, and who could confirm it.",
      fact: null,
    },
    {
      id: "action_3",
      title: "Leave everything as it is",
      action: "Change nothing for now and look again at a set time.",
      fact: null,
    },
  ];
  return {
    mode: "simulation",
    scenario: text,
    candidates,
    decision: {
      selectedId: "action_1",
      selectedTitle: candidates[0].title,
      selectedProbability: null,
      alternatives: {},
      humanReviewProbability: null,
      stakeProbability: null,
      urgencyScore: null,
      votes: null,
    },
    route: { outcome: "hold", reasons: ["no_model"], rule: RULE },
    timing: null,
    models: null,
  };
}
