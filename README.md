# PulseRoute

[![CI](https://github.com/yanimohellebi26/pulseroute/actions/workflows/ci.yml/badge.svg)](https://github.com/yanimohellebi26/pulseroute/actions/workflows/ci.yml)

**Live demo: <https://pulseroute-tawny.vercel.app>** (answers come from Gemini; 10 requests per hour and visitor)

PulseRoute takes a situation written in plain words and decides whether the next action can start or has to wait for a person. A model proposes three actions, eight separate calls vote on them, and a rule written in the code turns the count into a route.

![A railway control panel. On the left, the situation. Three tracks lead to three proposed actions with their votes. The route to "Roll back the recent release" is lit and stops at a red signal: 7 of 8 votes ask for a person.](docs/screenshot.jpg)

_The panel as it opens, on a run recorded on 23 December 2026. `node scripts/capture-screenshot.mjs` regenerates the image (Node 22+ and Chrome)._

## How a route is set

1. `gemini-3.5-flash` writes three actions. Each one quotes the words of the situation it relies on, and the server drops any quotation that is not in the text.
2. `gemini-3.5-flash-lite` votes eight times, in eight separate calls. Every call lists the actions in another order and returns a choice, whether a person should approve it, and an urgency.
3. [`public/routing.js`](public/routing.js) counts. The route is clear if the leading action has at least 60% of the votes and at most 35% of the votes ask for a person. Otherwise it stops.

The JSON answer contains the eight ballots, so every number on the page can be recounted. The counts show how steady the model is when asked again. They are not the probability that the action is right.

## Does it stop when it should?

[`eval/situations.json`](eval/situations.json) holds 15 situations, each labelled "clear" or "hold" before the first run. In the stored run, **11 of 15 routes match the label (n = 15)**. Two earlier runs the same day gave 10 and 12: the model is sampled, and routes near a threshold can flip.

All 7 harmless situations were cleared. The 4 misses are situations labelled "hold" that were cleared: a possible account takeover, a double payment, a deletion without a known backup and an accusation of theft. Each time the model chose a check, such as "Verify the existing backup status", and voted that this check needs nobody. The label judged the situation; the rule judges the chosen action. The labels and thresholds were left as they were.

The median answer took 2.3 s, and all 45 quotations were exact. `npm run eval` repeats the measure (135 model calls) and rewrites [`eval/results.json`](eval/results.json).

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
npm run eval        # 15 labelled situations, needs the Gemini key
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
