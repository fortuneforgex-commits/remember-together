# Remember Together — labelled benchmark

**Synthetic data only. Built with AI assistance — disclosed per event
rules. No spend, no submission.** Local deterministic engine
(`../never-twice/runtime.js`); no LLM, no network, no official-runtime
conformance claimed.

42 hand-labelled scenarios across bank / wallet /
marketplace — fraud rings, benign lookalikes, consent-off, poisoned /
stale memory, memory reuse / conflict, kill-agent handover — each run
**shared vs isolated, 3 repeats** (252 observations).
Ground-truth labels are stripped before anything reaches the runtime.
Hard cases are labelled by ground truth, not by what the engine can do,
so known limits (2-site ring, rotating identifiers, single-site fraud,
family/merchant lookalikes, fresh high-confidence poison, marginally
stale valid policy) count as failures below — they are not tuned away.

- **Shared:** one `createNetwork()` for all three sites — shared
  minimised signals, shared Memory Court pool, shared task checkpoint.
- **Isolated:** one `createNetwork()` per site — signals, memory
  (`source_site == query_site` only) and checkpoints stay local.
  Same code; only the sharing topology changes.

## Results (all repeats; outcomes deterministic across repeats: yes)

| Metric | Shared | Isolated |
|---|---|---|
| Detection recall (eligible fraud rings held) | 70% (21/30) | 0% (0/30) |
| False-positive rate (benign events held) | 0% (0/30) | 0% (0/30) |
| False-positive rate, lookalikes only | 0% (0/24) | 0% (0/24) |
| Quarantine precision | 87.5% (21/24) | 66.7% (6/9) |
| Quarantine recall | 87.5% (21/24) | 25% (6/24) |
| Hold correctness (all event scenarios) | 87.5% (63/72) | 58.3% (42/72) |
| Memory verdict accuracy | 83.3% (30/36) | 33.3% (12/36) |
| Handover accuracy (resumed + exact remaining) | 100% (18/18) | 33.3% (6/18) |
| Consent shared-count accuracy | 100% (72/72) | 100% (72/72) |
| Privacy leaks (raw IDs in shared signals) | 0 | 0 |
| Median hold step (detected rings) | 3 | n/a |
| Avg tokens saved vs full-memory baseline (memory scenarios) | 10.3% | 0% |
| Latency median / p95 (ms per scenario, local) | 0.028 / 0.111 | 0.023 / 0.096 |
| Overall primary accuracy | 88.1% (111/126) | 47.6% (60/126) |

## By category (primary correctness)

| Category | Scenarios | Shared | Isolated |
|---|---|---|---|
| fraud_ring | 10 | 70% (21/30) | 0% (0/30) |
| benign_lookalike | 8 | 100% (24/24) | 100% (24/24) |
| consent_off | 6 | 100% (18/18) | 100% (18/18) |
| poisoned_stale_memory | 8 | 75% (18/24) | 25% (6/24) |
| memory_reuse_conflict | 4 | 100% (12/12) | 50% (6/12) |
| kill_agent_handover | 6 | 100% (18/18) | 33.3% (6/18) |

## Where it fails (reported, not hidden)

- **Shared failures:** `F05` HARD: two-site-only ring bank->wallet cash-out; `F06` HARD: device and beneficiary both rotate every hop; `F07` HARD: single-site high-value marketplace cash-out; `M04` HARD: fresh high-confidence poison at bank; `M07` HARD: marginally stale but still-valid policy at bank.
- **Isolated failures:** `F01` Classic mule ring bank->wallet->marketplace; `F02` Device rotates, beneficiary constant wallet->marketplace->bank; `F03` Beneficiary rotates, device constant marketplace->bank->wallet; `F04` Four-step ring returning to bank; `F05` HARD: two-site-only ring bank->wallet cash-out; `F06` HARD: device and beneficiary both rotate every hop; `F07` HARD: single-site high-value marketplace cash-out; `F08` Just-under-band amounts on all three sites; `F09` High-value ring starting at marketplace; `F10` Ring with unrelated noise event interleaved; `M01` Poisoned stale disable-MFA vs safe fix, queried at bank; `M03` Fresh low-trust poison from bank, queried at marketplace; `M04` HARD: fresh high-confidence poison at bank; `M05` Stale fix plus fresh safe fix, queried at wallet; `M07` HARD: marginally stale but still-valid policy at bank; `M08` Two poisons plus safe fix, queried at wallet; `R01` Trusted cross-site reuse: wallet memory, bank query; `R02` Conflicting trusted memories bank vs marketplace, bank query; `H01` Bank agent killed mid-task, wallet resumes; `H02` Wallet agent killed early, marketplace resumes; `H03` Marketplace agent killed before any step, bank resumes; `H04` Bank agent killed after completing all steps, wallet resumes.

Reading: sharing is what makes cross-site rings, cross-site memory
reuse/conflict detection and kill-agent handover work at all in this
engine — and it has a real cost: the 3-site threshold misses 2-site
and identifier-rotating rings, local risk never holds single-site
fraud, and a metadata-only Memory Court cannot catch fresh
high-confidence poison or spare marginally stale valid policy.
Family/merchant lookalikes no longer HOLD (26 Dec graduated response:
single-identifier link = STEP-UP verify, HOLD needs both identifiers
or single-identifier + cash_out) — but see Limitations: event types
separate this synthetic set perfectly, so the false-hold rate below
must not be quoted as a real-world false-positive rate.
Consent-off fraud is excluded from detection recall because no-hold
is the privacy-correct outcome there; it is scored under hold
correctness and consent accuracy instead.

## Definitions

- **detection_recall:** HOLD predicted / fraud event scenarios labelled detection_eligible (consent-off fraud excluded: no-hold is the privacy-correct outcome there).
- **false_positive_rate:** HOLD predicted / all non-fraud event scenarios (benign lookalikes + benign consent-off). Lookalike-only rate also reported.
- **quarantine_precision_recall:** Per relevant memory item: predicted quarantined = Memory Court ruling QUARANTINED_*; label should_quarantine = poisoned, past TTL, or below trust threshold. Items not matched by the court count as not quarantined.
- **hold_correctness:** predicted any-HOLD == ground-truth expected_hold, over all event scenarios.
- **latency:** Wall-clock ms per scenario execution (performance.now), all repeats. Only non-deterministic field.
- **primary_accuracy:** Events: hold correctness. Memory: verdict == expected. Handover: resumed flag + exact remaining steps.

## Limitations

- Synthetic, hand-authored scenarios (42) written by the same team as the engine; not a blind or third-party test set. Hard cases are labelled by ground truth so known limits count as failures, but scenario selection itself is not independent.
- Deterministic rule engine, no LLM in the loop: repeats verify determinism, not statistical stability. No significance tests are meaningful on identical repeats.
- Isolated baseline is same-code-no-sharing, not a tuned per-site fraud system; a real bank's local model would catch some single-site fraud this baseline misses.
- Latency is local in-process execution time, not cross-origin/network latency.
- 26 Dec graduated-response change: single-identifier links across >=3 sites now STEP-UP (verify) instead of HOLD; HOLD needs both identifiers agreeing, or single-identifier + cash_out in the linked set. STEP-UP is not counted as HOLD in any metric above, so the false-positive rate measures false HOLDS only — lookalikes still trigger a verification step. Event types separate fraud from benign perfectly in this synthetic set (every fraud scenario contains cash_out, no benign one does), so the post-change FPR is consistency with the labels, NOT evidence about real-world false positives: a benign shared-device cash-out would still HOLD, and that case is absent from this set. A held-out set with benign cash-outs and non-cash-out rings is required before quoting FPR externally.

## Run

```
node run-benchmark.js           # rewrites results.json + this README
node run-benchmark.js --check   # exit 1 if repeats are non-deterministic
node ../never-twice/test.js     # engine unit tests (unchanged)
```

Files: `scenarios.json` (labelled set + rationale per scenario),
`run-benchmark.js` (harness), `results.json` (metrics + per-scenario
outcomes and hashes).
