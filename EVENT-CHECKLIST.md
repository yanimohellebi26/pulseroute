# Café Compute Paris — event checklist

## Before leaving

- [ ] Laptop and charger
- [ ] Phone hotspot tested
- [ ] Node.js 20+ available (`node --version`)
- [ ] Repository works with `npm run check`
- [ ] App opens at <http://127.0.0.1:4317>
- [ ] Cerebras account and API key ready
- [ ] Backboard hackathon registration complete: <https://backboard.io/hackathons>
- [ ] Backboard API key ready
- [ ] `.env` exists locally and is not committed
- [ ] One screenshot or short screen recording saved as an offline backup

## At STATION F (before 20:00 build time)

- [ ] Join Wi-Fi and retest both APIs
- [ ] Run one live request and confirm the green status badge
- [ ] Keep `DEMO_MODE=true` ready as a fallback
- [ ] Put the browser in presentation/full-screen mode
- [ ] Prepare one 20-second input and one high-stakes input
- [ ] Note actual Cerebras and Jev latency from the UI

## Demo flow (90 seconds)

1. **Problem (10s):** "Generative models propose actions, but application code needs explicit decisions and uncertainty."
2. **Input (10s):** Paste a messy live-operations situation.
3. **Cerebras (20s):** Point out the three generated strategies and generation latency.
4. **Jev (30s):** Show the selected action, full probability distribution, review probability, and urgency score.
5. **Route (15s):** Explain that the threshold sends consequential actions to a human and lets reversible ones continue.
6. **Close (5s):** "Cerebras creates the option space; Jev makes it executable."

## Good questions for the teams

- Cerebras: Which model and concurrency pattern gives the best latency for many parallel candidate generations?
- Cerebras: Is prompt caching useful for a stable system prompt in this workflow?
- Jev: How should `confidence` and the selected option probability be calibrated differently?
- Jev: What evaluation set size do you recommend before choosing a production threshold?
- Both: What trace fields should be stored to reproduce a decision later?
