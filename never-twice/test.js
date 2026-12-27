const assert = require("assert");
const { createNetwork } = require("./runtime.js");

// 1. Memory Court: poisoned/stale memory is quarantined, safe fix reused
let net = createNetwork();
let r = net.ask("Customer locked out after password reset cannot log in");
assert.strictEqual(r.verdict, "REUSED_AFTER_COURT", r.verdict);
assert.ok(r.answer.includes("never disable MFA"), r.answer);
assert.ok(r.trace.court.some(c => c.ruling.startsWith("QUARANTINED")), "court quarantined bad memory");

// 2. Trusted memory reused with measured token saving
r = net.ask("VPN drops every morning at 9am");
assert.strictEqual(r.verdict, "REUSED");
assert.ok(r.answer.includes("DHCP"));
assert.ok(r.trace.tokens_saved_pct > 0);

// 3. New problem stored once, then reused — never solved twice
const before = net.memory.length;
r = net.ask("Printer prints blank pages after firmware update");
assert.strictEqual(r.verdict, "NEW_STORED");
assert.strictEqual(net.memory.length, before + 1);
r = net.ask("Printer prints blank pages after firmware update");
assert.ok(r.verdict.startsWith("REUSED"), r.verdict);

// 4. Conflicting trusted memories escalate instead of guessing
net = createNetwork({ memory: [
  { id: "a", problem: "Refund for duplicate charge", fix: "Refund to original card within 5 days.", source_agent: "policy", source_site: "bank", confidence: 0.95, verified_days_ago: 1, ttl_days: 90, status: "active" },
  { id: "b", problem: "Refund for duplicate charge request", fix: "Issue store credit only, never card refund.", source_agent: "policy", source_site: "marketplace", confidence: 0.93, verified_days_ago: 1, ttl_days: 90, status: "active" }
]});
r = net.ask("Refund for duplicate charge");
assert.strictEqual(r.verdict, "CONFLICT_ESCALATED", r.verdict);

// 5. Cross-site ring: each fragment low-risk alone, HOLD together
net = createNetwork();
let e1 = net.ingestEvent("bank", { type: "new_account_inbound", device: "device-42", beneficiary: "ben-7", amount: 900 });
let e2 = net.ingestEvent("wallet", { type: "forward_funds", device: "device-42", beneficiary: "ben-7", amount: 850 });
let e3 = net.ingestEvent("marketplace", { type: "cash_out", device: "device-42", beneficiary: "ben-7", amount: 800 });
assert.ok(e1.localVerdict.startsWith("ALLOW") && e2.localVerdict.startsWith("ALLOW"));
assert.ok(e3.verdict.startsWith("HOLD"), e3.verdict);
assert.deepStrictEqual(e3.sitesInvolved.sort(), ["bank", "marketplace", "wallet"]);
// Minimisation: peers never received raw identifiers
assert.ok(net.sharedSignals.every(s => !JSON.stringify(s).includes("device-42") && !JSON.stringify(s).includes("ben-7")));

// 6. No consent = nothing shared
net = createNetwork();
const refused = net.shareSignal("bank", { type: "x", device: "d1", amount: 500 }, false);
assert.strictEqual(refused.shared, false);
assert.strictEqual(net.sharedSignals.length, 0);

// 7. Kill the agent: handover resumes without repeating completed steps
net = createNetwork();
net.startTask("bank", "Investigate ring", ["collect signals", "link entities", "hold cash-out", "write evidence trail"]);
net.completeStep("collect signals", "3 site fragments collected");
net.completeStep("link entities", "same hashed device on 3 sites");
net.killSite("bank");
assert.strictEqual(net.sites.bank.alive, false);
const resumed = net.resumeTask("wallet");
assert.strictEqual(resumed.resumed, true);
assert.deepStrictEqual(resumed.remaining, ["hold cash-out", "write evidence trail"]);
assert.strictEqual(resumed.alreadyTried.length, 2);

// 8. Every decision carries a replayable trace with a why
assert.ok(net.traces.every(t => t.kind && (t.why || t.title || t.step)));

// 9. Evidence export: deterministic replay + privacy receipt (JSON + readable)
function fullRun() {
  const n = createNetwork();
  n.ingestEvent("bank", { type: "new_account_inbound", device: "device-42", beneficiary: "ben-7", amount: 900 });
  n.ingestEvent("wallet", { type: "forward_funds", device: "device-42", beneficiary: "ben-7", amount: 850 });
  n.ingestEvent("marketplace", { type: "cash_out", device: "device-42", beneficiary: "ben-7", amount: 800 });
  n.ask("Customer locked out after password reset cannot log in");
  n.shareSignal("bank", { type: "x", device: "d1", amount: 500 }, false);
  return n;
}
const ev = fullRun().exportEvidence({ hold: { held: true, confirmedBy: "marketplace" } });
assert.strictEqual(ev.format, "remember-together.evidence/v1");
assert.strictEqual(ev.privacy_receipt.shared_count, 3);
assert.strictEqual(ev.privacy_receipt.consent_refusals.length, 1);
assert.ok(ev.verdicts[2].verdict.startsWith("HOLD"));
assert.strictEqual(ev.court_rulings[0].verdict, "REUSED_AFTER_COURT");
assert.deepStrictEqual(ev.replay.map(r => r.step), ev.replay.map((_, i) => i + 1), "replay steps sequential");
const evJson = JSON.stringify(ev);
assert.ok(!evJson.includes("device-42") && !evJson.includes("ben-7"), "export leaked raw IDs");
assert.ok(!/"amount":\s*(900|850|800)/.test(evJson), "export leaked exact amounts");
// Deterministic: identical runs export byte-identically (consent on/off diffable)
assert.strictEqual(JSON.stringify(fullRun().exportEvidence()), JSON.stringify(fullRun().exportEvidence()));
const evText = fullRun().formatEvidenceText(ev);
for (const needle of ["REPLAY (in order)", "PRIVACY RECEIPT", "Never shared: raw device ID",
  "HOLD", "explicit human confirmation", "MEMORY COURT", "REUSED_AFTER_COURT", "NOT CLAIMED"])
  assert.ok(evText.includes(needle), "readable export missing: " + needle);
assert.ok(!evText.includes("device-42") && !evText.includes("ben-7"), "readable export leaked raw IDs");

// 10. Graduated response (26 Dec): single-identifier link = STEP-UP, not HOLD
// Family shares one device, different beneficiaries, ordinary types:
net = createNetwork();
net.ingestEvent("bank", { type: "transfer_out", device: "dev-family", beneficiary: "ben-a", amount: 600 });
net.ingestEvent("wallet", { type: "payment", device: "dev-family", beneficiary: "ben-b", amount: 550 });
let fam = net.ingestEvent("marketplace", { type: "purchase", device: "dev-family", beneficiary: "ben-c", amount: 500 });
assert.ok(fam.verdict.startsWith("STEP-UP") && fam.networkRisk < 70, fam.verdict);
assert.strictEqual(fam.linkBasis, "single_identifier_step_up");
// Strangers pay the same legit merchant, different devices:
net = createNetwork();
net.ingestEvent("bank", { type: "payment", device: "dev-1", beneficiary: "ben-merchant", amount: 700 });
net.ingestEvent("wallet", { type: "payment", device: "dev-2", beneficiary: "ben-merchant", amount: 650 });
let mer = net.ingestEvent("marketplace", { type: "purchase", device: "dev-3", beneficiary: "ben-merchant", amount: 600 });
assert.ok(mer.verdict.startsWith("STEP-UP") && mer.networkRisk < 70, mer.verdict);
// Single-identifier link WITH cash-out in the linked set still HOLDs
// (mule typology intervention point; residual benign-cash-out FP risk):
net = createNetwork();
net.ingestEvent("wallet", { type: "forward_funds", device: "dev-x1", beneficiary: "ben-ring", amount: 5000 });
net.ingestEvent("marketplace", { type: "cash_out", device: "dev-x2", beneficiary: "ben-ring", amount: 4500 });
let ring1 = net.ingestEvent("bank", { type: "new_account_inbound", device: "dev-x3", beneficiary: "ben-ring", amount: 4000 });
assert.ok(ring1.verdict.startsWith("HOLD"), ring1.verdict);
assert.strictEqual(ring1.linkBasis, "single_identifier+cash_out");
// Both identifiers agreeing across 3 sites HOLDs even on ordinary types:
net = createNetwork();
net.ingestEvent("bank", { type: "transfer_out", device: "dev-same", beneficiary: "ben-same", amount: 600 });
net.ingestEvent("wallet", { type: "payment", device: "dev-same", beneficiary: "ben-same", amount: 550 });
let both = net.ingestEvent("marketplace", { type: "purchase", device: "dev-same", beneficiary: "ben-same", amount: 500 });
assert.ok(both.verdict.startsWith("HOLD"), both.verdict);
assert.strictEqual(both.linkBasis, "both_identifiers");

console.log("ALL TESTS PASS", JSON.stringify({
  court: "poisoned memory quarantined, safe fix reused",
  ring: "3 low-risk fragments -> HOLD across bank/wallet/marketplace",
  handover: resumed.remaining,
  traces: ev.replay.length,
  export: ev.replay.length + " replay steps, receipt " + ev.privacy_receipt.shared_count + " shared, deterministic",
  step_up: "family-device + merchant lookalikes STEP-UP not HOLD; single-ID+cash_out and both-ID still HOLD"
}));
