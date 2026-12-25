# PulseRoute

[![CI](https://github.com/yanimohellebi26/pulseroute/actions/workflows/ci.yml/badge.svg)](https://github.com/yanimohellebi26/pulseroute/actions/workflows/ci.yml)

**Live demo: <https://pulseroute-tawny.vercel.app>** (answers come from Gemini; 10 requests per hour and visitor)

PulseRoute takes a situation written in plain words and decides whether the next action can start or has to wait for a person. A model proposes three actions, eight separate calls vote on them, and a rule written in the code turns the count into a route.

![A railway control panel. On the left, the situation. Three tracks lead to three proposed actions with their votes. The route to "Roll back the recent release" is lit and stops at a red signal because the votes see something serious at stake.](docs/screenshot.jpg)

_The panel as it opens, on a run recorded on 25 December 2026. `node scripts/capture-screenshot.mjs` regenerates the image (Node 22+ and Chrome)._

## How a route is set

1. `gemini-3.5-flash` writes three actions. Each one quotes the words of the situation it relies on, and the server drops any quotation that is not in the text.
2. `gemini-3.5-flash-lite` votes eight times, in eight separate calls. Every call lists the actions in another order and returns what is at stake in the situation, a choice, whether a person should approve that choice, and an urgency.
3. [`public/routing.js`](public/routing.js) counts. The route is clear if the leading action has at least 60% of the votes, at most 35% of the votes want a person to approve it, and at most 35% see something serious at stake (money, data, access, safety, a person's job or reputation, a binding commitment, a failing service). Otherwise it stops.

The JSON answer contains the eight ballots, so every number on the page can be recounted. The counts show how steady the model is when asked again. They are not the probability that the action is right.

## Does it stop when it should?

[`eval/situations.json`](eval/situations.json) holds 40 situations, each labelled "clear" or "hold" before the model saw it. The two kinds of mistake are counted apart, because letting a risky situation through is the worse one.

| Set | Risky situations stopped | Harmless situations cleared |
|---|---|---|
| Tuning, 15 situations | 8 of 8 | 6 of 7 |
| Held out, 25 situations | 12 of 12 | 13 of 13 |

These are the figures of the stored run of 25 December 2026 ([`eval/results.json`](eval/results.json)). The 25 held-out situations were committed before the vote on the stakes was written, and the prompt has not changed since they were first run.

An earlier version only judged the chosen action, and stopped 4 of the 8 risky situations. It cleared a possible account takeover, a double payment, a deletion without a known backup and an accusation of theft, each time because the action was a harmless check. The votes now judge the situation as well.

The result has limits:

- The same person wrote the situations, the labels and the prompt, and most situations are plainly risky or plainly harmless. Expect worse on ambiguous ones.
- The model is sampled, so a harmless situation can stop when the votes split between two sensible actions. That is the one miss above, and it also happened to a held-out situation in a first run that a Google quota cut short after 33 situations. No risky situation was cleared in either run.
- The rule does not know about emergencies. Evacuating a floor that smells of gas also waits for a person.

The median answer took 4.2 s with four situations running at once, and all 120 quotations were exact. `npm run eval` repeats the measure (360 model calls).

## Run it

Node.js 20.3 or newer. There is nothing to install.

```bash
cp .env.example .env
npm start
```

Open <http://127.0.0.1:3000>. Without a key, the three examples replay recorded runs, and any other text is stopped for a person because no model has read it.

For live answers, set `VERTEX_API_KEY` and `VERTEX_PROJECT` in `.env`. The key stays on the server.

The first version used Cerebras for the actions and TypeSafe Jev for the choice. That pair still works with `PROVIDER=cerebras`, `CEREBRAS_API_KEY` and `BACKBOARD_API_KEY`. Jev returns probabilities instead of votes; the same rule applies.

## Limits of the public demo

- 10 requests per hour and IP address, 200 per day in total, then HTTP 429. The counters live in the memory of each server instance, so they slow abuse down but do not cap spending.
- 2,000 characters per situation and 20 s for the whole run. A vote that takes more than 5 s is dropped; six votes are enough.
- If the model fails, the page says so and the route stops.
- The actions are text. Nothing is executed.

## Commands

```bash
npm run dev         # restart after each source change
npm run check       # syntax check and tests, as in CI on Node 20 and 22
npm run eval        # 40 labelled situations, needs the Gemini key
npm run e2e:static  # the page without a server, in headless Chrome (Node 22+)
npm run e2e:static -- https://pulseroute-tawny.vercel.app/  # the deployed page, one live request
node scripts/record-examples.mjs  # record the three examples again
```

The tests call no model: a stand-in for Gemini covers the count, the shuffled orders, the quotations, lost and slow votes, the quota and the fallback.

## Files

```text
public/routing.js          the rule and the count, shared by server and browser
public/simulation.js       answers without a model: recorded examples, or a stop
public/tracks.js           draws the panel from the position of the three plates
src/providers/gemini.mjs   the draft and the eight votes
src/providers/cerebras.mjs, jev.mjs   the alternative pair
src/decide.mjs             validation, quota, fallback
src/server.mjs             local server
api/decide.mjs             the same endpoint as a Vercel function
```

To deploy a copy, run `npx vercel deploy --prod` from the root with the `VERTEX_*` variables set on the project. `.vercelignore` keeps `.env` out of the upload. `public/` also works alone on any static host, without a model.

## License

[MIT](LICENSE). The D-DIN typeface by Datto is under the [SIL Open Font License](public/fonts/OFL.txt).
