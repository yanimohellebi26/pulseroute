# PulseRoute

[![CI](https://github.com/yanimohellebi26/pulseroute/actions/workflows/ci.yml/badge.svg)](https://github.com/yanimohellebi26/pulseroute/actions/workflows/ci.yml)

**Live demo: <https://pulseroute-tawny.vercel.app>** (static version, runs in simulation mode with no API key; see [Static demo](#static-demo-no-key-and-no-install))

**Cerebras generates options at inference speed. Jev converts them into a typed decision that software can act on.**

PulseRoute is a zero-dependency Node.js demo prepared for Café Compute Paris. Paste a messy, time-sensitive situation and the pipeline:

1. asks Cerebras for three distinct actions;
2. sends the situation and candidates to TypeSafe Jev;
3. receives a `choice`, a human-review probability, and an urgency score;
4. turns those values into an explicit route.

The UI runs in simulation automatically when API keys are missing, so the demo never starts on a blank screen.

![PulseRoute decision cockpit: an incoming signal on the left; on the right, the three candidate actions with their probabilities, the human-review and urgency meters, and the final route](docs/screenshot.jpg)

_Screenshot in **simulation mode** (no API key): the candidates, probabilities and latencies shown are the app's fixed sample values, not measurements from Cerebras or Jev. Regenerate it with `node scripts/capture-screenshot.mjs` (Node 22+ and Chrome required)._

## Static demo, no key and no install

`public/` also works on its own, from any static host. When the page finds no `/api` backend, the badge switches to **Static demo · simulated** and decisions are computed in the browser by `public/simulation.js`, the same deterministic sample logic the server uses in simulation mode. No API key is needed, and no request leaves the browser.

- **Vercel (current deployment):** <https://pulseroute-tawny.vercel.app> serves `public/` only, with no environment variable. To redeploy: `npx vercel deploy public --prod --yes --project pulseroute`.
- **GitHub Pages:** in the repository settings, choose *Pages → Source: GitHub Actions*. From then on, `.github/workflows/pages.yml` publishes `public/` on every push to `main`. The workflow is skipped while Pages is disabled.
- **Any other static host:** serve the `public/` folder as is. Asset paths are relative, so a sub-path such as `/pulseroute/` works.
- **Check it:** `npm run e2e:static` serves `public/` under `/pulseroute/` without any API, drives headless Chrome through two scenarios and checks the routes (Node 22+ and Chrome required). Pass a URL to run the same checks on a deployed copy: `npm run e2e:static -- https://pulseroute-tawny.vercel.app/`.

The static demo shows the interface and the routing logic. It does not call Cerebras or Jev: for real model outputs, run the server with API keys (see below).

## Start in 30 seconds

Requirements: Node.js 20 or newer. There are no packages to install.

```bash
cp .env.example .env
npm start
```

Open <http://127.0.0.1:3000> (change `PORT` in `.env` if that port is taken). The yellow **Simulation ready** badge means the app is using deterministic sample decisions.

## Enable the live pipeline

Create the API keys, put them in `.env`, and restart the server:

```dotenv
DEMO_MODE=auto
CEREBRAS_API_KEY=your_key
BACKBOARD_API_KEY=your_key
```

The badge turns green and reads **Live APIs ready**. API keys stay on the server and are never sent to the browser.

- Cerebras console: <https://cloud.cerebras.ai/>
- Backboard console: <https://app.backboard.io/>
- Jev System One docs: <https://docs.backboard.io/sdk/system-one>
- Cerebras quickstart: <https://inference-docs.cerebras.ai/quickstart>

If a model is unavailable for the event account, change `CEREBRAS_MODEL` in `.env`. The default is `qwen-3.8-27b`; Jev uses the rolling alias `jev-latest`.

## Useful commands

```bash
npm run dev    # restart automatically after source changes
npm run lint   # node --check on every JS file
npm test       # run unit tests + server smoke test
npm run check  # lint + tests (what CI runs on Node 20 and 22)
npm run e2e:static  # keyless static demo in headless Chrome (Node 22+, Chrome)
```

## Tests

```bash
npm test
```

The suite uses the built-in `node:test` runner, so there is still nothing to install. It needs no API key and makes no network call outside `127.0.0.1`:

- `test/pipeline.test.mjs` covers configuration fallback, input validation, parsing of the Cerebras candidates, normalization of the Jev answers, the shared simulation module, and the simulation pipeline;
- `test/server.test.mjs` starts the real HTTP server on a free port in simulation mode, then checks the status endpoint, the static UI and its security headers, `/api/decide`, and the 400/404 error paths.

## Architecture

```text
Browser (public/)
  ├─ GET /api/status ── no backend? → static demo: public/simulation.js in the browser
  └─ POST /api/decide (src/server.mjs → src/pipeline.mjs)
       ├─ simulation mode → public/simulation.js (fixed sample decision)
       └─ live mode
            ├─ Cerebras /v1/chat/completions → 3 candidate actions
            └─ Backboard System One /threads/messages
                 ├─ choice: best_action
                 ├─ noul: human_review probability
                 └─ score: urgency
```

The important demo point is not only that the model chose an answer. Jev exposes the probability distribution and uncertainty, so application code can set its own threshold and keep a human in the loop for consequential decisions.

## Make it yours during build time

The fastest customization points are:

- edit the three Jev questions in `src/providers/jev.mjs`;
- change the Cerebras generation prompt in `src/providers/cerebras.mjs`;
- replace the final route in `public/app.js` with a webhook, Slack message, ticket, or agent tool call;
- adapt the example prompts in `public/index.html` to the vertical you want to pitch.

Do not wire the demo to irreversible actions. Use Jev's probability as a routing signal, not as automatic authorization.

## License

[MIT](LICENSE)
