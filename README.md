# Remember Together

**No single website saw enough to act. Their agents remembered together —
and can prove why they acted.**

Three independent agentic websites (a bank, a wallet, a marketplace) each
see one harmless fragment of a synthetic money-mule ring. Every local check
says "low risk", so the money would leave. The pattern exists only
*between* websites — where siloed sites cannot look, and where naive
sharing would leak raw customer identity.

With visitor consent, the sites' agents share minimised signals only
(hashed device/beneficiary + amount band — never raw identity, never exact
amounts) into governed shared memory. The third fragment makes the ring
visible; the cash-out is held, but only after explicit human confirmation.
A single shared identifier (family device, common merchant) earns STEP-UP
verification, not a hold. One click exports the evidence: a replay of who
knew what, in order, and a privacy receipt of exactly what each peer
received — and what was never shared. A Memory Court quarantines
stale/low-trust remembered fixes (a poisoned "disable MFA" memory),
reuses verified fixes, and escalates conflicting trusted memories to a
human instead of guessing. When an agent is killed mid-task, another site
resumes from the decision trace without repeating completed steps.

Built for Open Agentic Web (three cross-calling agentic websites +
reusable memory-governance primitive) and ContextCon theme 03, "Remember
the Attacker" (shared memory with a court, a receipt and a replay).

**Synthetic data only. Built with AI assistance — disclosed per event
rules.** No real customer data, no real money, no production fraud model.

## Verified live (27 Dec 2026)

- **Official conformance validator: PASS on all three live sites**
  (27 Dec 2026, official `check_site.mjs`, re-run after the final
  redesign): P1/P3/P5/P6 PASS, P2/P4 INFO (no Otari key set, so the
  real-model request is skipped; nothing is sent before consent),
  all file checks PASS. Verbatim: *"Result: PASS. The files and
  the page meet the Stage 1 criteria."*
- **Official partner check: 6/6 directed pairs** on live HTTPS origins
  (re-run 27 Dec 2026 after the redesign).
- **Meko live: caps 1, 2, 4, 5, 6 (5/8)** — smoke run plus a live
  three-fragment ring run (`ring-b897ec71`); see
  [`MEKO-EVIDENCE.md`](MEKO-EVIDENCE.md).

Judge path in one line: consent ON + fragment on bank → wallet →
marketplace; a Cloudflare Worker signal store
(`worker/signal-store.js`, Durable Object) links all three by one common
salted SHA-256 hash and verdict goes **ALLOW → STEP-UP → HOLD** with real
peerCount 0 → 1 → 2. Consent OFF → Worker stores nothing, `shared=false`.
Hold is refused without peer evidence from both other sites. (Live screenshots captured 27 Dec 2026
are in docs/screenshots (pre-redesign; recapture pending).)

## Try it — 60-second no-key judge path

- Bank: https://remember-together-bank.pages.dev/
- Wallet: https://remember-together-wallet.pages.dev/
- Marketplace: https://remember-together-marketplace.pages.dev/

What the hosted pages actually contain (exactly): a ring-progress
stepper (0/3 → 3/3 sites linked, verdict ALLOW → STEP-UP → HOLD), a
consent checkbox (unchecked by default; consent off sends nothing to
the Worker), one fragment button, Refresh peer evidence, Privacy
receipt, Confirm hold (enabled only at HOLD, human-confirmed),
Reset shared demo state, and a bring-your-own-key assistant panel.
Memory Court is an assistant action (it reads the question and
quarantines poisoned instructions such as "disable MFA and refund");
evidence-export/kill live in the local engine.

No key needed:
1. Open all three sites. Tick consent on each.
2. Run the fragment button on bank, then wallet, then marketplace.
   Watch verdict go ALLOW (peerCount 0) → STEP-UP (peerCount 1) → HOLD
   (peerCount 2, linked 3/3): three harmless fragments linked in the
   Worker by one salted hash (SHA-256 of a stated synthetic salt +
   synthetic entity id; synthetic data only).
3. Consent contrast: reload, leave consent unticked, run the fragment —
   `shared=false`. Nothing is shared. Refusal is the design.

With your own LLM key (optional): paste it into the assistant panel
(it stays in your browser) and ask the site agent to hold the synthetic
cash-out, show the privacy receipt, or ask Memory Court — the agent
proposes, you confirm; detection alone never executes a hold.

Full local judge path (verdicts, evidence export, Memory Court,
kill/resume): `open never-twice/index.html` or the three-origin server
below. Expected results are deterministic; a second cold run produces a
byte-identical evidence export.

## Run locally / reproduce

Zero dependencies; Node 18+ only.

```sh
npm test                                   # engine + three-origin + Meko mock tests
node never-twice/test.js                   # engine unit tests
node three-origin/test-three-origin.js     # 3 origins over real HTTP, ephemeral ports
node three-origin/server.js                # court :4100, bank :4101, wallet :4102, marketplace :4103
cd benchmark && node run-benchmark.js --check   # 42-scenario benchmark, determinism check
open never-twice/index.html                # single-page 60-second judge path
```

## Architecture

```
never-twice/runtime.js   Deterministic engine (zero deps, browser + Node):
                         minimisation, ring linking + graduated response
                         (STEP-UP vs HOLD), Memory Court (stale/low-trust
                         quarantine, conflict escalation), consent gate,
                         kill-agent handover, decision traces, evidence
                         export (replay + privacy receipt).
never-twice/index.html   Single-page judge path over the engine.
three-origin/server.js   Same engine as four local origins: court API
                         (/ingest /ask /hold /receipt /task /trace
                         /export.json|txt) + bank/wallet/marketplace pages
                         calling it cross-origin. HOLD needs confirmed:true.
hosted-sites/{bank,wallet,marketplace}/
                         The deployed Cloudflare Pages sites: per-site
                         page/actions/manifest/HOCON/network files plus the
                         vendored browser runtime (see Licensing).
meko/                    Meko (ContextCon) adapter + court wiring + tests.
benchmark/               42 hand-labelled synthetic scenarios, shared vs
                         isolated, same code (see caveats below).
```

Deterministic verdicts stay deterministic: ring scoring and Memory Court
rulings are court code, so judges get the same HOLD every run. There is no
LLM in the loop; the hosted sites offer a bring-your-own-key panel, and
the deterministic no-key path above needs no key at all.

## Meko integration (ContextCon)

Honest scope: the hosted product path is the Cloudflare Worker signal
store above. Meko is the evidence/context layer, live-verified by smoke
run (see MEKO-EVIDENCE.md for exactly what that run did and did not do);
the Meko API key lives in a secure vault and cannot be extracted into a
Worker secret by the agent, so the Worker does not call Meko live.

`meko/meko-client.js` is a small MCP JSON-RPC client (initialize, session
id, SSE/JSON responses, Bearer + User-Agent) plus REST artifact helpers.
`meko/court-meko.js` wires the court endpoints to it behind a fallback
flag (`MEKO_ENABLED=1` **and** a key; otherwise the local engine answers
and the response is labelled `fallback-local` — a Meko outage degrades the
label, never the verdict):

| # | Capability | Wiring |
|---|---|---|
| 1 | Conversations | Each fragment = conversation + turn per site agent; court verdicts on a court-agent thread |
| 2 | Memory private→shared | Consent → private `memory_add` of the minimised signal; ring link → `memory_promote` to collective memory. Consent off → nothing written or promoted |
| 4 | Knowledge | Promoted signals retrievable via `knowledgebase_search`; consent-off signals absent. Court-rules upload (`court-rules.md`) is wired but optional (`MEKO_UPLOAD_RULES=1`) |
| 5 | Artifacts | Confirmed HOLD → evidence pack `artifact_put`; content hash returned for portal cross-check |
| 6 | Decision tracing | Turns carry `reasoning` + `plan`; `track_token_usage` records court-side deterministic counts (labelled as such — no LLM spend) |

Honesty notes: with one account/key, Meko private memory is private to
the account — Meko does not enforce bank-vs-wallet privacy. The consent
gate and minimisation are court-enforced; Meko enforces
private(account) → shared(datapack collective) via promotion. The adapter
is mock-tested offline (`node meko/meko.test.mjs`,
`node meko/court-meko.test.mjs`, zero quota) **and live-verified**:
on 27 Dec 2026 the live smoke passed against the real endpoint —
caps **1, 2, 4, 5, 6 (5/8)**, run `smoke-bfeaa73f`, datapack
`remember-together`, artifact hash matching local SHA-256,
followed by a live three-fragment ring run `ring-b897ec71` (3 conversations,
3 private memories promoted at ring link, evidence artifact hash matched).
Caps 3, 7, 8 are not claimed.
Live API notes baked into the client: `conversation_id` required on
most tools, `agent_id` must match the conversation, `memory_add`
field is `text`, datapack name field is `datapack_name`, artifacts
via MCP `artifact_put` with base64 content.

To run it yourself: create a free Meko account, create a datapack, and
generate an API key (Settings → API Keys). The key goes only into your
secret store / environment — never into code, chat, or this repo:

```sh
MEKO_API_KEY=<from your secret store> MEKO_DATAPACK_ID=<datapack id> \
  MEKO_UPLOAD_RULES=1 node meko/live-smoke.mjs
```

## Benchmark — read the caveats with the numbers

"On 42 hand-labelled synthetic scenarios (252 observations, shared vs
isolated, same code, deterministic): shared memory detects 70% of
eligible fraud rings vs 0% isolated; Memory Court quarantine
precision/recall 87.5%; consent handling 100% correct with zero raw-ID
leaks. Limits: scenarios authored by us after reading the engine (not
blind or pre-registered); isolated baseline is same-code-no-sharing and structurally cannot reach the HOLD threshold (local risk caps below it), so 0% is structural, not
a tuned per-site fraud model; event types separate this synthetic set
perfectly, so the 0% false-hold rate is label consistency, not a
real-world false-positive estimate — benign shared-device cash-outs
would still hold and are absent from the set. Known misses: 2-site
rings, rotating identifiers, single-site fraud, fresh high-confidence
poison, marginally stale valid policy."

Full table, per-category results, failure list and definitions:
[`benchmark/README.md`](benchmark/README.md). Reproduce with
`cd benchmark && node run-benchmark.js --check`.

## Licensing

Original code in this repo (engine, three-origin demo, benchmark, Meko
adapter, per-site pages/actions/manifests) is MIT — see
[`LICENSE`](LICENSE).

`hosted-sites/*/runtime/` is a vendored copy of the
[nsdeploy](https://github.com/cognizant-ai-lab/nsdeploy) browser runtime
(Apache-2.0, commit `53a787c`, 2026-11-11) with local edits, as documented
in each copy's `runtime/README.md`; its license text is preserved at
`hosted-sites/*/runtime/LICENSE.txt` and `hosted-sites/*/LICENSE`. It is
included so the hosted sites are reproducible exactly as deployed; it is
not our code and is not covered by the MIT license above. See
[`NOTICE.md`](NOTICE.md).
