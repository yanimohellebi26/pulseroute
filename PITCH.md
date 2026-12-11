# PulseRoute — pitch notes

## One sentence

PulseRoute turns an ambiguous real-time signal into candidate actions with Cerebras, then uses Jev to select and safely route the next move with explicit probabilities.

## Why this combination matters

- **Cerebras** makes generating and iterating over multiple options feel immediate.
- **Jev** returns a decision primitive rather than persuasive prose: choice, probabilities, score, confidence.
- **The code** owns the threshold and the action. A high-impact result can go to a human instead of being executed blindly.

## Live narration

> A normal chatbot would give us one confident paragraph. PulseRoute separates generation from judgment. Cerebras quickly creates three distinct actions. Jev sees the situation and those candidates, then returns a typed choice, probability distribution, urgency score, and the likelihood that a human should review it. The application — not the model — decides what that threshold means.

## If someone asks "is this just an LLM judge?"

Jev is used as a System One model with typed questions. The useful distinction in this demo is the contract: the app receives decision-shaped values it can route directly, instead of parsing an open-ended review. The demo also keeps the candidate generation and decision stages observable and replaceable.

## Next extension

Fan out five Cerebras workers in parallel, evaluate each result with Jev, and stream the current best safe action into a voice or operations interface.
