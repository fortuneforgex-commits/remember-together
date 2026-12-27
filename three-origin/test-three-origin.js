// Integration test: three separate origins + court, over real HTTP.
// Ephemeral ports (0) so it never collides with a running demo.
"use strict";
const assert = require("assert");
const { start } = require("./server.js");

(async () => {
  const { origins, courtOrigin, close } = await start({ court: 0, bank: 0, wallet: 0, marketplace: 0 });
  const post = async (path, payload, origin) => {
    const r = await fetch(courtOrigin + path, { method: "POST",
      headers: { "Content-Type": "application/json", ...(origin ? { Origin: origin } : {}) },
      body: JSON.stringify(payload) });
    return { status: r.status, cors: r.headers.get("access-control-allow-origin"), data: await r.json() };
  };
  try {
    // 1. Three genuinely distinct origins, each serving its own site page
    const distinct = new Set(Object.values(origins));
    assert.strictEqual(distinct.size, 3, "bank/wallet/marketplace must be 3 distinct origins");
    for (const [id, origin] of Object.entries(origins)) {
      const html = await (await fetch(origin + "/")).text();
      assert.ok(html.includes("No single website saw enough to act"), id + " page lead");
      assert.ok(html.includes(courtOrigin), id + " page calls court cross-origin");
      const manifest = await (await fetch(origin + "/agent-manifest.draft.json")).json();
      assert.ok(manifest.spec_note.includes("DRAFT"), id + " manifest stays draft-labelled");
    }
    // CORS preflight from a site origin (what the browser sends before POST)
    const pre = await fetch(courtOrigin + "/ingest", { method: "OPTIONS",
      headers: { Origin: origins.bank, "Access-Control-Request-Method": "POST" } });
    assert.strictEqual(pre.status, 204);
    assert.strictEqual(pre.headers.get("access-control-allow-origin"), "*");

    // 2. Ring across origins: ALLOW, ALLOW, HOLD (confirmation still required)
    await post("/reset", {});
    const e1 = await post("/ingest", { site: "bank", type: "new_account_inbound", amount: 900, consent: true }, origins.bank);
    const e2 = await post("/ingest", { site: "wallet", type: "forward_funds", amount: 850, consent: true }, origins.wallet);
    const e3 = await post("/ingest", { site: "marketplace", type: "cash_out", amount: 800, consent: true }, origins.marketplace);
    assert.ok(e1.data.verdict.startsWith("ALLOW"), e1.data.verdict);
    assert.ok(e2.data.verdict.startsWith("ALLOW"), e2.data.verdict);
    assert.ok(e3.data.verdict.startsWith("HOLD"), e3.data.verdict);
    assert.deepStrictEqual(e3.data.sitesInvolved.sort(), ["bank", "marketplace", "wallet"]);
    assert.strictEqual(e3.data.hold_requires_confirmation, true);
    assert.strictEqual(e3.cors, "*", "court answers cross-origin");

    // 3. Irreversible hold gate: unconfirmed refused, confirmed executes
    const unconfirmed = await post("/hold", { site: "marketplace" }, origins.marketplace);
    assert.strictEqual(unconfirmed.status, 400);
    assert.strictEqual(unconfirmed.data.held, false);
    const confirmed = await post("/hold", { site: "marketplace", confirmed: true }, origins.marketplace);
    assert.strictEqual(confirmed.status, 200);
    assert.strictEqual(confirmed.data.held, true);

    // 4. Privacy receipt: minimised only, no raw synthetic identifiers/amounts
    const receipt = await (await fetch(courtOrigin + "/receipt")).json();
    assert.strictEqual(receipt.shared.length, 3);
    const raw = JSON.stringify(receipt.shared);
    assert.ok(!raw.includes("device-42") && !raw.includes("ben-7"), "raw IDs leaked");
    assert.ok(receipt.shared.every((s) => s.amount_band === "<1k" && !("amount" in s)));
    assert.strictEqual(receipt.hold.held, true);

    // 4b. Evidence export over HTTP: JSON + readable, minimised, hold recorded
    const exp = await (await fetch(courtOrigin + "/export.json")).json();
    assert.strictEqual(exp.format, "remember-together.evidence/v1");
    assert.strictEqual(exp.privacy_receipt.shared_count, 3);
    assert.strictEqual(exp.hold.held, true);
    assert.ok(exp.verdicts[2].verdict.startsWith("HOLD"));
    assert.deepStrictEqual(exp.replay.map((r) => r.step), exp.replay.map((_, i) => i + 1));
    const expTxt = await (await fetch(courtOrigin + "/export.txt")).text();
    for (const needle of ["REPLAY (in order)", "PRIVACY RECEIPT", "Never shared: raw device ID", "NOT CLAIMED"])
      assert.ok(expTxt.includes(needle), "export.txt missing: " + needle);
    assert.ok(!JSON.stringify(exp).includes("device-42") && !expTxt.includes("ben-7"), "export leaked raw IDs");
    const bankHtml = await (await fetch(origins.bank + "/")).text();
    assert.ok(bankHtml.includes("Evidence export"), "site page exposes export button");

    // 5. Consent off: nothing shared, no ring, no HOLD
    await post("/reset", {});
    for (const [site, type, amount] of [["bank", "new_account_inbound", 900],
      ["wallet", "forward_funds", 850], ["marketplace", "cash_out", 800]]) {
      const r = await post("/ingest", { site, type, amount, consent: false }, origins[site]);
      assert.ok(!r.data.verdict.startsWith("HOLD"), site + " must not HOLD without consent");
    }
    const receiptOff = await (await fetch(courtOrigin + "/receipt")).json();
    assert.strictEqual(receiptOff.shared.length, 0);

    // 6. Memory Court + kill/handover over HTTP
    const ask = await post("/ask", {}, origins.bank);
    assert.strictEqual(ask.data.verdict, "REUSED_AFTER_COURT");
    await post("/task", { action: "start" });
    await post("/task", { action: "complete", step: "collect signals", note: "3 fragments" });
    await post("/task", { action: "complete", step: "link entities", note: "same hashed device" });
    await post("/task", { action: "kill", site: "bank" });
    const resumed = await post("/task", { action: "resume", site: "wallet" }, origins.wallet);
    assert.deepStrictEqual(resumed.data.remaining, ["hold cash-out", "write evidence trail"]);

    console.log("THREE-ORIGIN TESTS PASS", JSON.stringify({
      origins: 3, ring: "ALLOW/ALLOW/HOLD across origins",
      hold_gate: "unconfirmed 400, confirmed 200",
      receipt: "3 minimised signals, no raw IDs",
      consent_off: "0 shared, no HOLD",
      court: ask.data.verdict, handover: resumed.data.remaining,
      export: exp.replay.length + " replay steps, json+txt, no raw IDs" }));
  } finally { close(); }
})().catch((e) => { console.error("FAIL", e); process.exit(1); });
