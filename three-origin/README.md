# Remember Together — local three-origin demo

Advance on the single-page prototype (`../never-twice/index.html`): the
three sites are now **separate origins** calling a shared Memory Court
cross-origin from the browser, which is the shape the final hosted build
needs. Still a local demo — **not** the official
cognizant-ai-labs/agentic-web runtime, no spec conformance claimed
(official validator page checks still unproven; partner check passed 6/6 on the live HTTPS origins 26 Dec 2026).

## Run
```
node server.js
# court       http://127.0.0.1:4100  (shared governed memory API)
# bank        http://127.0.0.1:4101
# wallet      http://127.0.0.1:4102
# marketplace http://127.0.0.1:4103
```
Open bank → run fragment (ALLOW) → wallet → run fragment (ALLOW) →
marketplace → run fragment (**HOLD** + confirmation card; detection alone
does not execute the hold — confirm to record it, decline to refuse).
Each page also has Privacy receipt (exactly what peers received: hashed
IDs + amount band, never raw identity/exact amount) and Ask Memory Court
(poisoned "disable MFA" memory quarantined, safe fix reused). Untick
consent and re-run: nothing is shared, no ring, no HOLD.
Reset between runs: `curl -X POST http://127.0.0.1:4100/reset`.

## Test
```
node test-three-origin.js   # ephemeral ports, real HTTP
node ../never-twice/test.js # engine tests, unchanged
```
Covers: 3 distinct origins serving own pages + draft manifests, CORS
preflight, ALLOW/ALLOW/HOLD across origins, hold gate (unconfirmed → 400,
confirmed → 200), minimised receipt (no raw IDs), consent-off (0 shared,
no HOLD), Memory Court verdict, kill-agent handover over HTTP.

## What this de-risks / what it does not
- De-risks: cross-origin call pattern, per-site pages/actions, consent +
  confirmation-card flow, receipt/court/handover as network services.
  Hosting later = deploy these four services to real origins (or fold the
  court into the official network model) — no engine rewrite.
- The deployed HTTPS sites live in `../hosted-sites/` (official runtime +
  HOCON, partner check 6/6 on live origins); this local demo remains the
  dependency-free reproduction path. Official validator page checks and
  the Meko live smoke are tracked in the top-level README — neither is
  claimed here.

Synthetic data only. Built with AI assistance — disclosed per event rules.
