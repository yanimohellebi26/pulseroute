// The routing rule, shared by the server and the browser. The model never sees it: it only
// votes. This code turns the shares into one of two outcomes.
//   clear: the action can start without anyone approving it
//   hold:  the action waits for a person

export const RULE = Object.freeze({
  minLeadShare: 0.6, // the leading action needs at least 60% of the votes (5 of 8)
  maxReviewShare: 0.35, // above 35% of votes asking for a person, it waits (3 of 8)
  maxStakeShare: 0.35, // same limit for votes that see something serious at stake in the situation
});

export function decideRoute({ leadShare, reviewShare, stakeShare }, rule = RULE) {
  const reasons = [];
  if (!(leadShare >= rule.minLeadShare)) reasons.push("split_vote");
  if (!(reviewShare <= rule.maxReviewShare)) reasons.push("review_requested");
  if (!(stakeShare <= rule.maxStakeShare)) reasons.push("serious_stakes");
  return { outcome: reasons.length ? "hold" : "clear", reasons, rule };
}

const URGENCY = ["low", "medium", "high"];
export const STAKES = ["none", "money", "data", "access", "safety", "person", "commitment", "service"];

// Everything shown on the page is recomputed from the ballots alone.
export function countBallots(ballots, candidates) {
  const total = ballots.length;
  const byAction = Object.fromEntries(candidates.map(({ id }) => [id, 0]));
  const urgency = Object.fromEntries(URGENCY.map((level) => [level, 0]));
  const stakes = Object.fromEntries(STAKES.map((kind) => [kind, 0]));
  let review = 0;
  for (const ballot of ballots) {
    byAction[ballot.choice] += 1;
    urgency[ballot.urgency] += 1;
    stakes[ballot.stake] += 1;
    if (ballot.needsPerson) review += 1;
  }
  // On a tie the first action listed is shown; a tie never reaches 60%, so it always waits.
  const selected = candidates.reduce((best, item) => (byAction[item.id] > byAction[best.id] ? item : best));
  return {
    selectedId: selected.id,
    selectedTitle: selected.title,
    selectedProbability: byAction[selected.id] / total,
    alternatives: Object.fromEntries(candidates.map(({ id }) => [id, byAction[id] / total])),
    humanReviewProbability: review / total,
    stakeProbability: (total - stakes.none) / total,
    urgencyScore: URGENCY.reduce((sum, level, value) => sum + value * urgency[level], 0) / total,
    votes: { total, byAction, review, stakes, urgency, ballots },
  };
}
