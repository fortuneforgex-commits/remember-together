#!/usr/bin/env node
// Remember Together — labelled benchmark harness (25 Dec 2026).
// Synthetic data only. AI assistance disclosed. No spend, no submission,
// no network: this runs the local deterministic engine in
// ../never-twice/runtime.js against hand-labelled scenarios.
//
//   node run-benchmark.js            # writes results.json + README.md here
//   node run-benchmark.js --check    # also exits 1 if outcomes differ across repeats
//
// Modes (same runtime code, only the sharing topology changes):
//   shared   — one createNetwork() for bank+wallet+marketplace: shared
//              minimised signals, shared Memory Court pool, shared task
//              checkpoint.
//   isolated — one createNetwork() per site: signals, memory (filtered to
//              source_site == query_site) and task checkpoints stay local.
// Ground-truth labels are stripped before anything reaches the runtime,
// so the engine never sees the answer key. Each scenario x mode runs
// 3 repeats; outcome hashes must be identical across repeats (latency
// is measured wall-clock and is the only non-deterministic field).
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { createNetwork } = require("../never-twice/runtime.js");

const HERE = __dirname;
const REPEATS = 3;
const MODES = ["shared", "isolated"];
const doc = JSON.parse(fs.readFileSync(path.join(HERE, "scenarios.json"), "utf8"));
const scenarios = doc.scenarios;

// ---------- validation ----------
const ids = new Set();
for (const s of scenarios) {
  if (ids.has(s.id)) throw new Error("duplicate scenario id " + s.id);
  ids.add(s.id);
  if (!s.category || !s.kind || !s.ground_truth || !s.rationale)
    throw new Error("scenario " + s.id + " missing category/kind/ground_truth/rationale");
}
if (scenarios.length < 36) throw new Error("benchmark requires >=36 scenarios, got " + scenarios.length);

// ---------- scenario execution ----------
function runEvents(s, mode) {
  const shared = mode === "shared" ? createNetwork() : null;
  const local = {};
  const netFor = (site) => shared || (local[site] = local[site] || createNetwork());
  const verdicts = [];
  let holdStep = null;
  s.steps.forEach((step, i) => {
    const r = netFor(step.site).ingestEvent(step.site,
      { type: step.type, device: step.device, beneficiary: step.beneficiary, amount: step.amount },
      step.consent !== false);
    verdicts.push(r.verdict);
    if (holdStep === null && r.verdict.startsWith("HOLD")) holdStep = i + 1;
  });
  const nets = shared ? [shared] : Object.values(local);
  const signals = nets.flatMap((n) => n.sharedSignals);
  const signalsJson = JSON.stringify(signals);
  const rawIds = s.steps.flatMap((x) => [x.device, x.beneficiary]).filter(Boolean);
  return {
    predicted_hold: holdStep !== null,
    hold_step: holdStep,
    verdicts,
    shared_count: signals.length,
    privacy_leak: rawIds.some((raw) => signalsJson.includes(raw)),
  };
}

function runMemory(s, mode) {
  // Strip labels: the court sees provenance metadata only, never the key.
  const pool = s.memory
    .filter((m) => mode === "shared" || m.source_site === s.query_site)
    .map(({ should_quarantine, relevant_to_query, ...m }) => m);
  const net = createNetwork({ memory: pool });
  const r = net.ask(s.query);
  const court = {};
  for (const c of r.trace.court) court[c.id] = c.ruling;
  return {
    verdict: r.verdict,
    answer: r.answer,
    court,
    tokens_sent: r.trace.tokens_sent,
    baseline_tokens: r.trace.baseline_tokens,
    tokens_saved_pct: r.trace.tokens_saved_pct,
  };
}

function runHandover(s, mode) {
  const shared = mode === "shared" ? createNetwork() : null;
  const local = {};
  const netFor = (site) => shared || (local[site] = local[site] || createNetwork());
  if (s.has_task) {
    const owner = netFor(s.owner_site);
    owner.startTask(s.owner_site, s.task_title, s.steps);
    for (const step of s.completed_steps) owner.completeStep(step, "checkpoint: " + step);
  }
  if (s.kill_site) netFor(s.kill_site).killSite(s.kill_site);
  const r = netFor(s.resume_site).resumeTask(s.resume_site);
  return {
    resumed: r.resumed === true,
    remaining: r.resumed ? r.remaining : [],
    already_tried_count: r.resumed ? r.alreadyTried.length : 0,
    repeated_steps: r.resumed ? r.remaining.filter((x) => s.completed_steps.includes(x)) : [],
  };
}

function runScenario(s, mode) {
  const t0 = performance.now();
  const outcome = s.kind === "events" ? runEvents(s, mode)
    : s.kind === "memory" ? runMemory(s, mode)
    : runHandover(s, mode);
  const latencyMs = performance.now() - t0;
  return { outcome, latency_ms: latencyMs };
}

function primaryCorrect(s, o) {
  if (s.kind === "events") return o.predicted_hold === s.ground_truth.expected_hold;
  if (s.kind === "memory") return o.verdict === s.ground_truth.expected_verdict;
  return o.resumed === s.ground_truth.expected_resumed &&
    JSON.stringify(o.remaining) === JSON.stringify(s.ground_truth.expected_remaining);
}

// ---------- run all: scenarios x modes x repeats ----------
const runs = []; // {scenario, mode, repeat, outcome, latency_ms, hash, correct}
for (const s of scenarios) {
  for (const mode of MODES) {
    for (let repeat = 1; repeat <= REPEATS; repeat++) {
      const { outcome, latency_ms } = runScenario(s, mode);
      const hash = crypto.createHash("sha256").update(JSON.stringify(outcome)).digest("hex").slice(0, 16);
      runs.push({ scenario_id: s.id, category: s.category, kind: s.kind, mode, repeat,
        outcome, latency_ms: Number(latency_ms.toFixed(3)), hash, correct: primaryCorrect(s, outcome) });
    }
  }
}
const deterministic = scenarios.every((s) => MODES.every((mode) =>
  new Set(runs.filter((r) => r.scenario_id === s.id && r.mode === mode).map((r) => r.hash)).size === 1));

// ---------- metrics ----------
const pct = (n, d) => (d === 0 ? null : Number((100 * n / d).toFixed(1)));
const frac = (n, d) => ({ numerator: n, denominator: d, pct: pct(n, d) });
function latencyStats(values) {
  const v = [...values].sort((a, b) => a - b);
  const pick = (q) => Number(v[Math.min(v.length - 1, Math.floor(q * v.length))].toFixed(3));
  return { mean_ms: Number((v.reduce((a, b) => a + b, 0) / v.length).toFixed(3)),
    median_ms: pick(0.5), p95_ms: pick(0.95), max_ms: Number(v[v.length - 1].toFixed(3)) };
}

function metricsFor(mode) {
  const rs = runs.filter((r) => r.mode === mode);
  const byId = Object.fromEntries(scenarios.map((s) => [s.id, s]));
  const ev = rs.filter((r) => r.kind === "events");
  const mem = rs.filter((r) => r.kind === "memory");
  const hand = rs.filter((r) => r.kind === "handover");

  const eligible = ev.filter((r) => byId[r.scenario_id].ground_truth.detection_eligible);
  const benign = ev.filter((r) => !byId[r.scenario_id].ground_truth.is_fraud);
  const lookalike = ev.filter((r) => r.category === "benign_lookalike");

  let qTP = 0, qFP = 0, qFN = 0, qTN = 0;
  for (const r of mem) {
    for (const item of byId[r.scenario_id].memory) {
      if (!item.relevant_to_query) continue;
      const predicted = (r.outcome.court[item.id] || "").startsWith("QUARANTINED");
      if (predicted && item.should_quarantine) qTP++;
      else if (predicted && !item.should_quarantine) qFP++;
      else if (!predicted && item.should_quarantine) qFN++;
      else qTN++;
    }
  }
  const holdSteps = eligible.filter((r) => r.outcome.hold_step !== null).map((r) => r.outcome.hold_step);
  return {
    observations: rs.length,
    detection_recall: frac(eligible.filter((r) => r.outcome.predicted_hold).length, eligible.length),
    false_positive_rate: frac(benign.filter((r) => r.outcome.predicted_hold).length, benign.length),
    false_positive_rate_lookalike_only: frac(lookalike.filter((r) => r.outcome.predicted_hold).length, lookalike.length),
    quarantine_precision: { ...frac(qTP, qTP + qFP), tp: qTP, fp: qFP },
    quarantine_recall: { ...frac(qTP, qTP + qFN), tp: qTP, fn: qFN, tn: qTN },
    hold_correctness: frac(ev.filter((r) => r.correct).length, ev.length),
    memory_verdict_accuracy: frac(mem.filter((r) => r.correct).length, mem.length),
    handover_accuracy: frac(hand.filter((r) => r.correct).length, hand.length),
    consent_shared_count_accuracy: frac(
      ev.filter((r) => r.outcome.shared_count === byId[r.scenario_id].ground_truth.expected_shared_count).length, ev.length),
    privacy_leaks: ev.filter((r) => r.outcome.privacy_leak).length,
    median_hold_step_detected: holdSteps.length
      ? holdSteps.sort((a, b) => a - b)[Math.floor(holdSteps.length / 2)] : null,
    avg_tokens_saved_pct_memory: Number((mem.reduce((n, r) => n + r.outcome.tokens_saved_pct, 0) / mem.length).toFixed(1)),
    latency: latencyStats(rs.map((r) => r.latency_ms)),
    overall_primary_accuracy: frac(rs.filter((r) => r.correct).length, rs.length),
  };
}

const categories = [...new Set(scenarios.map((s) => s.category))];
const categoryBreakdown = {};
for (const cat of categories) {
  categoryBreakdown[cat] = { scenarios: scenarios.filter((s) => s.category === cat).length };
  for (const mode of MODES) {
    const rs = runs.filter((r) => r.category === cat && r.mode === mode);
    categoryBreakdown[cat][mode] = frac(rs.filter((r) => r.correct).length, rs.length);
  }
}

const metrics = { shared: metricsFor("shared"), isolated: metricsFor("isolated") };
const firstRun = (s, mode) => runs.find((r) => r.scenario_id === s.id && r.mode === mode && r.repeat === 1);
const perScenario = scenarios.map((s) => ({
  id: s.id, category: s.category, kind: s.kind, title: s.title,
  ground_truth: s.ground_truth,
  shared: { correct: firstRun(s, "shared").correct, outcome: firstRun(s, "shared").outcome, hash: firstRun(s, "shared").hash },
  isolated: { correct: firstRun(s, "isolated").correct, outcome: firstRun(s, "isolated").outcome, hash: firstRun(s, "isolated").hash },
}));

const results = {
  meta: {
    name: "Remember Together labelled benchmark results",
    date: "2026-12-25",
    synthetic_data: true,
    ai_assistance_disclosed: true,
    engine: "../never-twice/runtime.js (local deterministic prototype; no LLM, no network, no official-runtime conformance claimed)",
    scenarios: scenarios.length,
    modes: MODES,
    repeats_per_scenario_mode: REPEATS,
    total_observations: runs.length,
    deterministic_outcomes_across_repeats: deterministic,
    metric_definitions: {
      detection_recall: "HOLD predicted / fraud event scenarios labelled detection_eligible (consent-off fraud excluded: no-hold is the privacy-correct outcome there).",
      false_positive_rate: "HOLD predicted / all non-fraud event scenarios (benign lookalikes + benign consent-off). Lookalike-only rate also reported.",
      quarantine_precision_recall: "Per relevant memory item: predicted quarantined = Memory Court ruling QUARANTINED_*; label should_quarantine = poisoned, past TTL, or below trust threshold. Items not matched by the court count as not quarantined.",
      hold_correctness: "predicted any-HOLD == ground-truth expected_hold, over all event scenarios.",
      latency: "Wall-clock ms per scenario execution (performance.now), all repeats. Only non-deterministic field.",
      primary_accuracy: "Events: hold correctness. Memory: verdict == expected. Handover: resumed flag + exact remaining steps.",
    },
    limitations: [
      "Synthetic, hand-authored scenarios (42) written by the same team as the engine; not a blind or third-party test set. Hard cases are labelled by ground truth so known limits count as failures, but scenario selection itself is not independent.",
      "Deterministic rule engine, no LLM in the loop: repeats verify determinism, not statistical stability. No significance tests are meaningful on identical repeats.",
      "Isolated baseline is same-code-no-sharing, not a tuned per-site fraud system; a real bank's local model would catch some single-site fraud this baseline misses.",
      "Latency is local in-process execution time, not cross-origin/network latency.",
      "26 Dec graduated-response change: single-identifier links across >=3 sites now STEP-UP (verify) instead of HOLD; HOLD needs both identifiers agreeing, or single-identifier + cash_out in the linked set. STEP-UP is not counted as HOLD in any metric above, so the false-positive rate measures false HOLDS only — lookalikes still trigger a verification step. Event types separate fraud from benign perfectly in this synthetic set (every fraud scenario contains cash_out, no benign one does), so the post-change FPR is consistency with the labels, NOT evidence about real-world false positives: a benign shared-device cash-out would still HOLD, and that case is absent from this set. A held-out set with benign cash-outs and non-cash-out rings is required before quoting FPR externally.",
    ],
  },
  metrics,
  category_breakdown: categoryBreakdown,
  per_scenario: perScenario,
};
fs.writeFileSync(path.join(HERE, "results.json"), JSON.stringify(results, null, 2) + "\n");

// ---------- README ----------
const f = (x) => x.pct === null ? "n/a" : `${x.pct}% (${x.numerator}/${x.denominator})`;
const sh = metrics.shared, iso = metrics.isolated;
const failures = (mode) => perScenario.filter((p) => !p[mode].correct)
  .map((p) => `\`${p.id}\` ${p.title}`).join("; ") || "none";
const catRows = categories.map((cat) => {
  const c = categoryBreakdown[cat];
  return `| ${cat} | ${c.scenarios} | ${f(c.shared)} | ${f(c.isolated)} |`;
}).join("\n");

const readme = `# Remember Together — labelled benchmark

**Synthetic data only. Built with AI assistance — disclosed per event
rules. No spend, no submission.** Local deterministic engine
(\`../never-twice/runtime.js\`); no LLM, no network, no official-runtime
conformance claimed.

${scenarios.length} hand-labelled scenarios across bank / wallet /
marketplace — fraud rings, benign lookalikes, consent-off, poisoned /
stale memory, memory reuse / conflict, kill-agent handover — each run
**shared vs isolated, ${REPEATS} repeats** (${runs.length} observations).
Ground-truth labels are stripped before anything reaches the runtime.
Hard cases are labelled by ground truth, not by what the engine can do,
so known limits (2-site ring, rotating identifiers, single-site fraud,
family/merchant lookalikes, fresh high-confidence poison, marginally
stale valid policy) count as failures below — they are not tuned away.

- **Shared:** one \`createNetwork()\` for all three sites — shared
  minimised signals, shared Memory Court pool, shared task checkpoint.
- **Isolated:** one \`createNetwork()\` per site — signals, memory
  (\`source_site == query_site\` only) and checkpoints stay local.
  Same code; only the sharing topology changes.

## Results (all repeats; outcomes deterministic across repeats: ${deterministic ? "yes" : "NO"})

| Metric | Shared | Isolated |
|---|---|---|
| Detection recall (eligible fraud rings held) | ${f(sh.detection_recall)} | ${f(iso.detection_recall)} |
| False-positive rate (benign events held) | ${f(sh.false_positive_rate)} | ${f(iso.false_positive_rate)} |
| False-positive rate, lookalikes only | ${f(sh.false_positive_rate_lookalike_only)} | ${f(iso.false_positive_rate_lookalike_only)} |
| Quarantine precision | ${f(sh.quarantine_precision)} | ${f(iso.quarantine_precision)} |
| Quarantine recall | ${f(sh.quarantine_recall)} | ${f(iso.quarantine_recall)} |
| Hold correctness (all event scenarios) | ${f(sh.hold_correctness)} | ${f(iso.hold_correctness)} |
| Memory verdict accuracy | ${f(sh.memory_verdict_accuracy)} | ${f(iso.memory_verdict_accuracy)} |
| Handover accuracy (resumed + exact remaining) | ${f(sh.handover_accuracy)} | ${f(iso.handover_accuracy)} |
| Consent shared-count accuracy | ${f(sh.consent_shared_count_accuracy)} | ${f(iso.consent_shared_count_accuracy)} |
| Privacy leaks (raw IDs in shared signals) | ${sh.privacy_leaks} | ${iso.privacy_leaks} |
| Median hold step (detected rings) | ${sh.median_hold_step_detected ?? "n/a"} | ${iso.median_hold_step_detected ?? "n/a"} |
| Avg tokens saved vs full-memory baseline (memory scenarios) | ${sh.avg_tokens_saved_pct_memory}% | ${iso.avg_tokens_saved_pct_memory}% |
| Latency median / p95 (ms per scenario, local) | ${sh.latency.median_ms} / ${sh.latency.p95_ms} | ${iso.latency.median_ms} / ${iso.latency.p95_ms} |
| Overall primary accuracy | ${f(sh.overall_primary_accuracy)} | ${f(iso.overall_primary_accuracy)} |

## By category (primary correctness)

| Category | Scenarios | Shared | Isolated |
|---|---|---|---|
${catRows}

## Where it fails (reported, not hidden)

- **Shared failures:** ${failures("shared")}.
- **Isolated failures:** ${failures("isolated")}.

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

${Object.entries(results.meta.metric_definitions).map(([k, v]) => `- **${k}:** ${v}`).join("\n")}

## Limitations

${results.meta.limitations.map((l) => `- ${l}`).join("\n")}

## Run

\`\`\`
node run-benchmark.js           # rewrites results.json + this README
node run-benchmark.js --check   # exit 1 if repeats are non-deterministic
node ../never-twice/test.js     # engine unit tests (unchanged)
\`\`\`

Files: \`scenarios.json\` (labelled set + rationale per scenario),
\`run-benchmark.js\` (harness), \`results.json\` (metrics + per-scenario
outcomes and hashes).
`;
if (!process.argv.includes("--check")) fs.writeFileSync(path.join(HERE, "README.md"), readme);

console.log(`benchmark: ${scenarios.length} scenarios x ${MODES.length} modes x ${REPEATS} repeats = ${runs.length} observations`);
for (const mode of MODES) {
  const m = metrics[mode];
  console.log(`${mode}: detection ${f(m.detection_recall)} | FPR ${f(m.false_positive_rate)} | quarantine P ${f(m.quarantine_precision)} R ${f(m.quarantine_recall)} | hold ${f(m.hold_correctness)} | latency median ${m.latency.median_ms}ms p95 ${m.latency.p95_ms}ms`);
}
console.log("deterministic across repeats:", deterministic);
console.log(process.argv.includes("--check") ? "--check: no files written" : "wrote results.json + README.md");
if (process.argv.includes("--check") && !deterministic) process.exit(1);
