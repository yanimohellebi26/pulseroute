# PulseRoute

[![CI](https://github.com/yanimohellebi26/pulseroute/actions/workflows/ci.yml/badge.svg)](https://github.com/yanimohellebi26/pulseroute/actions/workflows/ci.yml)

**Cerebras generates options at inference speed. Jev converts them into a typed decision that software can act on.**

PulseRoute is a zero-dependency Node.js demo prepared for Café Compute Paris. Paste a messy, time-sensitive situation and the pipeline:

1. asks Cerebras for three distinct actions;
2. sends the situation and candidates to TypeSafe Jev;
3. receives a `choice`, a human-review probability, and an urgency score;
4. turns those values into an explicit route.

The UI runs in simulation automatically when API keys are missing, so the demo never starts on a blank screen.

![PulseRoute decision cockpit: an incoming signal on the left; on the right, the three candidate actions with their probabilities, the human-review and urgency meters, and the final route](docs/screenshot.jpg)

_Screenshot in **simulation mode** (no API key): the candidates, probabilities and latencies shown are the app's fixed sample values, not measurements from Cerebras or Jev. Regenerate it with `node scripts/capture-screenshot.mjs` (Node 22+ and Chrome required)._

## Start in 30 seconds

Requirements: Node.js 20 or newer. There are no packages to install.

```bash
cp .env.example .env
npm start
```

Open <http://127.0.0.1:4317>. The yellow **Simulation ready** badge means the app is using deterministic sample decisions. This workspace uses port `4317` because port `3000` is already occupied; change `PORT` in `.env` whenever needed.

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
```

## Tests

```bash
npm test
```

The suite uses the built-in `node:test` runner, so there is still nothing to install. It needs no API key and makes no network call outside `127.0.0.1`:

- `test/pipeline.test.mjs` covers configuration fallback, input validation, parsing of the Cerebras candidates, normalization of the Jev answers, and the simulation pipeline;
- `test/server.test.mjs` starts the real HTTP server on a free port in simulation mode, then checks the status endpoint, the static UI and its security headers, `/api/decide`, and the 400/404 error paths.

## Architecture

```text
Browser
  └─ POST /api/decide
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
