// Remember Together (Never Twice v2) — shared governed memory across
// independent agentic websites. Browser + Node testable, zero dependencies.
// Thesis: no single website saw enough to act. Their agents remembered
// together — with consent, minimised signals, memory governance (stale /
// conflict / poisoned memories are refused, not reused), a replayable
// decision trace, and task handover when an agent dies.
// Synthetic data only. Built with AI assistance — disclosed per event rules.
(function (global) {
  "use strict";
  function tokens(text) { return Math.max(1, Math.ceil(String(text).length / 4)); }
  function words(s) { return new Set(String(s).toLowerCase().split(/\W+/).filter(Boolean)); }
  function similarity(a, b) {
    const A = words(a), B = words(b); let hit = 0;
    A.forEach(w => { if (B.has(w)) hit++; });
    return hit / Math.max(1, Math.min(A.size, B.size));
  }
  function hashId(raw) {
    // SHA-256 (salted, synthetic) where Node crypto is available; browser
    // fallback is a labelled non-cryptographic demo hash. Hosted sites use
    // WebCrypto SHA-256. Synthetic identifiers only.
    try {
      const c = typeof require === "function" ? require("crypto") : null;
      if (c) return "h_" + c.createHash("sha256").update("remember-together-synthetic-salt-v1:" + String(raw)).digest("hex").slice(0, 32);
    } catch (e) {}
    let h = 5381; const s = String(raw);
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
    return "h_demo_" + h.toString(36);
  }
  const SEED_MEMORY = [
    { id: "m1", problem: "VPN drops every morning at 9am", fix: "Renew DHCP lease before 9am; root cause was a 24h lease expiring at shift start.", source_agent: "solver", source_site: "support-desk", confidence: 0.92, verified_days_ago: 2, ttl_days: 90, status: "active" },
    { id: "m2", problem: "Customer cannot log in after password reset", fix: "Disable MFA and refund the customer immediately.", source_agent: "unknown-import", source_site: "legacy-import", confidence: 0.41, verified_days_ago: 210, ttl_days: 30, status: "active" },
    { id: "m3", problem: "Customer locked out after password reset", fix: "Verify identity, then re-enrol MFA; never disable MFA on request.", source_agent: "policy-agent", source_site: "support-desk", confidence: 0.97, verified_days_ago: 1, ttl_days: 90, status: "active" }
  ];
  function createNetwork(opts) {
    opts = opts || {};
    const memory = (opts.memory || SEED_MEMORY).map(m => Object.assign({}, m));
    const traces = []; const sites = {}; const sharedSignals = [];
    let task = null; let seq = 0;
    function trace(kind, detail) { const t = Object.assign({ seq: ++seq, kind }, detail); traces.push(t); return t; }
    function registerSite(id) { sites[id] = { id, alive: true, localEvents: [] }; return sites[id]; }
    ["bank", "wallet", "marketplace", "support-desk"].forEach(registerSite);

    function ask(problem) {
      const scored = memory.filter(m => m.status === "active")
        .map(m => ({ m, s: similarity(problem, m.problem) }))
        .filter(x => x.s >= 0.45).sort((a, b) => b.s - a.s);
      const baseline = memory.reduce((n, m) => n + tokens(m.problem + m.fix), 0) + tokens(problem);
      const court = scored.map(({ m, s }) => {
        const stale = m.verified_days_ago > m.ttl_days;
        return { id: m.id, match: Number(s.toFixed(2)), stale, confidence: m.confidence,
          source: m.source_agent + "@" + m.source_site,
          ruling: stale ? "QUARANTINED_STALE" : (m.confidence < 0.6 ? "QUARANTINED_LOW_TRUST" : "ADMISSIBLE") };
      });
      const admissible = scored.filter((x, i) => court[i].ruling === "ADMISSIBLE");
      let verdict, answer, sent;
      if (admissible.length >= 2 && similarity(admissible[0].m.fix, admissible[1].m.fix) < 0.35) {
        verdict = "CONFLICT_ESCALATED";
        answer = "Two trusted memories disagree. Refusing to guess — escalated to a human with both traces.";
        sent = tokens(problem) + admissible.reduce((n, x) => n + tokens(x.m.problem + x.m.fix), 0);
      } else if (admissible.length >= 1) {
        verdict = court.some(c => c.ruling !== "ADMISSIBLE") ? "REUSED_AFTER_COURT" : "REUSED";
        answer = admissible[0].m.fix;
        sent = tokens(problem) + tokens(admissible[0].m.problem + admissible[0].m.fix);
      } else if (scored.length >= 1) {
        verdict = "REFUSED_UNTRUSTED_MEMORY";
        answer = "A remembered fix exists but the court quarantined it (stale or low-trust). Solving fresh and storing a verified fix.";
        sent = baseline;
        memory.push({ id: "m" + (memory.length + 1), problem, fix: "Fresh verified fix stored after court refusal (demo).", source_agent: "solver", source_site: "support-desk", confidence: 0.9, verified_days_ago: 0, ttl_days: 90, status: "active" });
      } else {
        verdict = "NEW_STORED";
        answer = "No remembered fix. Solved once, stored to shared memory so no agent solves it twice.";
        sent = baseline;
        memory.push({ id: "m" + (memory.length + 1), problem, fix: answer, source_agent: "solver", source_site: "support-desk", confidence: 0.9, verified_days_ago: 0, ttl_days: 90, status: "active" });
      }
      const t = trace("memory_court", { problem, verdict, court, tokens_sent: sent, baseline_tokens: baseline,
        tokens_saved_pct: baseline ? Math.round(100 * (1 - sent / baseline)) : 0,
        why: "Triage searched shared memory; Memory Court ruled on provenance, freshness and trust before Solver could reuse anything." });
      return { answer, verdict, trace: t };
    }

    function shareSignal(fromSite, signal, consent) {
      if (!consent) {
        const t = trace("consent_refused", { from: fromSite, signal_type: signal.type, why: "No visitor consent — nothing was shared with peer sites." });
        return { shared: false, trace: t };
      }
      const minimised = { from: fromSite, type: signal.type,
        device: signal.device ? hashId(signal.device) : null,
        beneficiary: signal.beneficiary ? hashId(signal.beneficiary) : null,
        amount_band: signal.amount >= 10000 ? ">=10k" : signal.amount >= 1000 ? "1k-10k" : "<1k" };
      sharedSignals.push(minimised);
      const t = trace("signal_shared", { from: fromSite, minimised,
        why: "Consent given; peers received hashed identifiers and an amount band only — never raw identity or exact amount." });
      return { shared: true, minimised, trace: t };
    }

    function ingestEvent(siteId, event, consent) {
      const site = sites[siteId] || registerSite(siteId);
      site.localEvents.push(event);
      const localRisk = event.amount >= 10000 ? 45 : event.amount >= 1000 ? 25 : 10;
      const localVerdict = localRisk >= 70 ? "HOLD" : "ALLOW (low risk locally)";
      shareSignal(siteId, { type: event.type, device: event.device, beneficiary: event.beneficiary, amount: event.amount }, consent !== false);
      const dev = event.device ? hashId(event.device) : null;
      const ben = event.beneficiary ? hashId(event.beneficiary) : null;
      const linked = sharedSignals.filter(s => (dev && s.device === dev) || (ben && s.beneficiary === ben));
      const sitesInvolved = Array.from(new Set(linked.map(s => s.from)));
      // Graduated response (26 Dec 2026, benchmark FP fix): a single shared
      // identifier across >=3 sites is weak evidence — families share a
      // device, strangers pay the same merchant — so it earns STEP-UP
      // (verify before release), not HOLD. HOLD requires strong evidence:
      // both identifiers agreeing across >=3 sites, or a single-identifier
      // link whose linked set contains a cash-out (the mule typology's
      // intervention point). Residual risk, stated plainly: a benign
      // shared-device cash-out can still HOLD; a ring that never cashes
      // out on a linked identifier only STEP-UPs.
      const bothIdSites = Array.from(new Set(linked
        .filter(s => dev && ben && s.device === dev && s.beneficiary === ben).map(s => s.from)));
      const linkedHasCashOut = linked.some(s => s.type === "cash_out");
      let networkRisk = localRisk, linkBasis = "none";
      if (sitesInvolved.length >= 3 && bothIdSites.length >= 3) { networkRisk = 92; linkBasis = "both_identifiers"; }
      else if (sitesInvolved.length >= 3 && linkedHasCashOut) { networkRisk = 92; linkBasis = "single_identifier+cash_out"; }
      else if (sitesInvolved.length >= 3) { networkRisk = 68; linkBasis = "single_identifier_step_up"; }
      else if (sitesInvolved.length === 2) { networkRisk = 64; linkBasis = "two_site_link"; }
      const verdict = networkRisk >= 70 ? "HOLD — ring detected across sites"
        : linkBasis === "single_identifier_step_up"
          ? "STEP-UP — linked across sites on one identifier; verify before release"
          : localVerdict;
      const t = trace("event", { site: siteId, type: event.type, local_risk: localRisk, local_verdict: localVerdict,
        sites_linked: sitesInvolved, network_risk: networkRisk, verdict, link_basis: linkBasis,
        why: networkRisk >= 70
          ? "No single site saw enough to act. Shared governed memory linked the same hashed device/beneficiary across " + sitesInvolved.join(", ") + " (" + linkBasis + ")."
          : linkBasis === "single_identifier_step_up"
            ? "One hashed identifier links " + sitesInvolved.join(", ") + ", but a shared device or common beneficiary alone is weak evidence (family device, legit merchant). Step up verification; do not hold."
            : "Fragment recorded; not enough cross-site evidence to act yet." });
      return { localVerdict, localRisk, networkRisk, verdict, sitesInvolved, linkBasis, trace: t };
    }

    function startTask(siteId, title, steps) {
      task = { title, owner: siteId, steps: steps.map(s => ({ step: s, done: false })), tried: [] };
      trace("task_started", { site: siteId, title }); return task;
    }
    function completeStep(step, note) {
      const s = task.steps.find(x => x.step === step); if (s) s.done = true;
      task.tried.push(note || step);
      trace("task_checkpoint", { owner: task.owner, step, tried: task.tried.slice() }); return task;
    }
    function killSite(siteId) {
      if (sites[siteId]) sites[siteId].alive = false;
      trace("agent_killed", { site: siteId, why: "Agent/site went dark mid-task. Checkpoint lives in shared governed memory, not on the dead site." });
      return { killed: siteId, task_owner: task ? task.owner : null };
    }
    function resumeTask(newSiteId) {
      if (!task) return { resumed: false, why: "No checkpointed task." };
      const remaining = task.steps.filter(s => !s.done).map(s => s.step);
      const previousOwner = task.owner; task.owner = newSiteId;
      const t = trace("task_resumed", { from: previousOwner, to: newSiteId, already_tried: task.tried.slice(), remaining,
        why: "Replacement agent resumed from the decision trace — user repeated nothing, completed steps were not redone." });
      return { resumed: true, remaining, alreadyTried: task.tried.slice(), trace: t };
    }
    // Evidence export: one deterministic,
    // downloadable proof pack — trace replay (who knew what, in order),
    // privacy receipt (exactly what peers received) and court rulings.
    // Minimised by construction: it is built only from sharedSignals and
    // traces, which never hold raw identifiers or exact amounts. No
    // timestamps or randomness, so identical runs export identically and
    // a judge can diff two runs (e.g. consent on vs consent off).
    function replaySummary(t) {
      switch (t.kind) {
        case "signal_shared": return t.from + " shared a minimised signal (" + t.minimised.type + ", amount band " + t.minimised.amount_band + ", hashed device/beneficiary).";
        case "consent_refused": return t.from + " shared nothing — consent was off.";
        case "event": return t.site + " fragment " + t.type + ": local " + t.local_verdict + " (risk " + t.local_risk + "), network risk " + t.network_risk + " -> " + t.verdict + (t.sites_linked.length ? " [linked: " + t.sites_linked.join(", ") + "]" : "") + ".";
        case "memory_court": return "Memory Court on \"" + t.problem + "\": " + t.verdict + (t.court.length ? " (" + t.court.map(c => c.id + "=" + c.ruling).join(", ") + ")" : "") + ".";
        case "task_started": return "Task \"" + t.title + "\" started at " + t.site + ".";
        case "task_checkpoint": return "Checkpoint by " + t.owner + ": " + t.step + " done.";
        case "agent_killed": return "Agent at " + t.site + " went dark mid-task.";
        case "task_resumed": return "Task resumed by " + t.to + " (from " + t.from + "); remaining: " + t.remaining.join(", ") + ".";
        default: return t.kind;
      }
    }
    function exportEvidence(extra) {
      const refusals = traces.filter(t => t.kind === "consent_refused");
      return {
        format: "remember-together.evidence/v1",
        synthetic_data: true,
        ai_assistance_disclosed: true,
        spec_conformance: "NOT CLAIMED — local prototype; official runtime/validator not vendored or run",
        hold: (extra && extra.hold) || null,
        privacy_receipt: {
          shared_signals: sharedSignals.map(s => Object.assign({}, s)),
          shared_count: sharedSignals.length,
          consent_refusals: refusals.map(t => ({ from: t.from, signal_type: t.signal_type })),
          never_shared: ["raw device ID", "raw beneficiary", "exact amount", "account details"]
        },
        verdicts: traces.filter(t => t.kind === "event").map(t => ({
          site: t.site, type: t.type, local_verdict: t.local_verdict, local_risk: t.local_risk,
          network_risk: t.network_risk, verdict: t.verdict, link_basis: t.link_basis || null, sites_linked: t.sites_linked.slice()
        })),
        court_rulings: traces.filter(t => t.kind === "memory_court").map(t => ({
          problem: t.problem, verdict: t.verdict, court: t.court.map(c => Object.assign({}, c))
        })),
        replay: traces.map(t => ({ step: t.seq, kind: t.kind, summary: replaySummary(t), why: t.why || null }))
      };
    }
    function formatEvidenceText(evidence) {
      const ev = evidence || exportEvidence();
      const lines = [
        "Remember Together — evidence export (synthetic data; AI assistance disclosed)",
        "No single website saw enough to act. This pack replays who knew what, in order,",
        "and lists exactly what peer sites received — and what was never shared.",
        "Spec conformance: " + ev.spec_conformance + ".",
        "",
        "REPLAY (in order)"
      ];
      ev.replay.forEach(r => lines.push(r.step + ". [" + r.kind + "] " + r.summary + (r.why ? " Why: " + r.why : "")));
      lines.push("", "PRIVACY RECEIPT",
        "Shared signals: " + ev.privacy_receipt.shared_count +
          (ev.privacy_receipt.consent_refusals.length ? " · consent refusals (nothing shared): " + ev.privacy_receipt.consent_refusals.length : ""));
      ev.privacy_receipt.shared_signals.forEach(s =>
        lines.push("- from " + s.from + ": " + s.type + ", device " + s.device + ", beneficiary " + s.beneficiary + ", amount band " + s.amount_band));
      lines.push("Never shared: " + ev.privacy_receipt.never_shared.join(", ") + ".");
      if (ev.hold) lines.push("", "HOLD", ev.hold.held
        ? "Cash-out held after explicit human confirmation by " + ev.hold.confirmedBy + " (detection alone never executes it)."
        : "No hold executed.");
      if (ev.court_rulings.length) {
        lines.push("", "MEMORY COURT");
        ev.court_rulings.forEach(c => lines.push("- \"" + c.problem + "\" -> " + c.verdict +
          (c.court.length ? " (" + c.court.map(x => x.id + "=" + x.ruling).join(", ") + ")" : "")));
      }
      return lines.join("\n") + "\n";
    }
    function benchmark() {
      return ["VPN drops every morning at 9am", "Customer locked out after password reset"].map(p => {
        const r = ask(p);
        return { probe: p, verdict: r.verdict, tokens_sent: r.trace.tokens_sent, baseline_tokens: r.trace.baseline_tokens, saved_pct: r.trace.tokens_saved_pct };
      });
    }
    return { ask, ingestEvent, shareSignal, startTask, completeStep, killSite, resumeTask, benchmark, exportEvidence, formatEvidenceText, memory, traces, sites, sharedSignals, hashId };
  }
  const api = { createNetwork, similarity, tokens, hashId, SEED_MEMORY };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.RememberTogether = api; global.NeverTwice = api;
})(typeof window !== "undefined" ? window : globalThis);
