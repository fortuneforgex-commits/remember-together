# Meko live evidence — Remember Together

**Live-verified 27 Dec 2026 (~13:06 IST). Caps 1, 2, 4, 5, 6 = 5/8.
Caps 3, 7, 8 are not claimed.**

| Item | Value |
|---|---|
| Smoke run | `smoke-bfeaa73f` — PASS, 11 steps |
| Datapack | `remember-together` (`0efea381-80d2-41b3-8a94-db61acfa9849`) |
| Quota used | turns 1 / searches 3 / memoryAdds 1 / other 5 |

| # | Capability | Live proof in smoke |
|---|---|---|
| 1 | Conversations | One conversation + one turn created by the smoke script (single court-agent; NOT per-fragment in the live run) |
| 2 | Memory private→shared | One placeholder minimised signal (`h_smoke`) added private and promoted immediately by the smoke script; no ring existed in the live run. Per-fragment promotion is wired in `meko/court-meko.js` and mock-tested, not live-proven |
| 4 | Knowledge | Promoted signal found via knowledge search. Consent-off contrast searched a string never submitted, so it proves absence of that string only — weak evidence, stated plainly |
| 5 | Artifacts | Small evidence stub stored via `artifact_put`; returned hash matched local SHA-256 |
| 6 | Decision tracing | Turn carried reasoning + plan; token usage tracked (`track_token_usage`) |

Honesty notes: synthetic data only. With one account/key, Meko private
memory is private to the account; the consent gate and minimisation are
court-enforced, Meko enforces private→shared promotion. No API key is in
this repo — reproduce with your own free Meko account/key in your secret
store: `MEKO_API_KEY=<secret store> node meko/live-smoke.mjs`.

Scope correction (27 Dec, advisor cross-exam): this was a smoke script proving the 5 capabilities work live against Meko; it is not the hosted product path. Hosted linking runs on the Cloudflare Worker signal store. Meko key is in a secure vault, not extractable into a Worker secret by the agent.
