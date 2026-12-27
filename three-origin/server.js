// Remember Together — local THREE-ORIGIN demo.
//
// Why: yesterday's prototype is one page simulating three sites. The final
// Open Agentic entry must be three separate origins whose agents call each
// other. This file proves that shape locally, before hosting exists:
//   bank        http://127.0.0.1:4101   (own origin)
//   wallet      http://127.0.0.1:4102   (own origin)
//   marketplace http://127.0.0.1:4103   (own origin)
//   court       http://127.0.0.1:4100   (shared governed memory, CORS API)
// Each site page runs in its own origin and calls the court cross-origin
// from the browser (fetch + CORS preflight), exactly the call pattern the
// hosted build needs. The irreversible HOLD is not executed by detection:
// the marketplace page must show a confirmation card and POST /hold with
// confirmed:true; the court refuses an unconfirmed hold.
//
// Honesty: this is NOT the official cognizant-ai-labs/agentic-web runtime,
// NOT spec-conforming, and claims no conformance. Official runtime +
// validator page checks remain unproven. Synthetic data only; AI
// assistance disclosed. Zero dependencies; engine = ../never-twice/runtime.js.
"use strict";
const http = require("http");
const { createNetwork } = require("../never-twice/runtime.js");

const SITES = {
  bank:        { port: 4101, label: "Northbank (demo)",    fragment: { type: "new_account_inbound", amount: 900 },
                 blurb: "A new account receives funds. Locally: low risk." },
  wallet:      { port: 4102, label: "SwiftWallet (demo)",  fragment: { type: "forward_funds", amount: 850 },
                 blurb: "A wallet forwards funds on. Locally: low risk." },
  marketplace: { port: 4103, label: "OpenMarket (demo)",   fragment: { type: "cash_out", amount: 800 },
                 blurb: "A seller cashes out. Locally: low risk — unless the ring is visible." },
};
const COURT_PORT = 4100;
const DEMO_DEVICE = "device-42", DEMO_BENEFICIARY = "ben-7"; // synthetic

let net = createNetwork();
let holdState = { held: false, confirmedBy: null };

function cors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*"); // local demo only
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
}
function json(res, code, obj) {
  cors(res);
  res.writeHead(code, { "Content-Type": "application/json" });
  res.end(JSON.stringify(obj));
}
function body(req) {
  return new Promise((resolve) => {
    let d = ""; req.on("data", (c) => (d += c));
    req.on("end", () => { try { resolve(d ? JSON.parse(d) : {}); } catch { resolve({}); } });
  });
}

function courtHandler() {
  return async (req, res) => {
    const url = new URL(req.url, "http://court");
    if (req.method === "OPTIONS") { cors(res); res.writeHead(204); return res.end(); }
    if (url.pathname === "/health") return json(res, 200, { ok: true, role: "shared governed memory (Memory Court)", spec_conformance: "NOT CLAIMED — local demo, official runtime not vendored" });
    if (url.pathname === "/reset" && req.method === "POST") {
      net = createNetwork(); holdState = { held: false, confirmedBy: null };
      return json(res, 200, { reset: true });
    }
    if (url.pathname === "/ingest" && req.method === "POST") {
      const b = await body(req);
      if (!SITES[b.site]) return json(res, 400, { error: "unknown site" });
      const r = net.ingestEvent(b.site,
        { type: b.type, device: DEMO_DEVICE, beneficiary: DEMO_BENEFICIARY, amount: Number(b.amount) || 0 },
        b.consent === true);
      return json(res, 200, { site: b.site, localVerdict: r.localVerdict, networkRisk: r.networkRisk,
        verdict: r.verdict, sitesInvolved: r.sitesInvolved,
        hold_requires_confirmation: r.verdict.startsWith("HOLD") && !holdState.held,
        why: r.trace.why });
    }
    if (url.pathname === "/hold" && req.method === "POST") {
      const b = await body(req);
      // Irreversible action gate: detection alone never executes the hold.
      if (b.confirmed !== true)
        return json(res, 400, { error: "confirmation required: show the consent/confirmation card first", held: false });
      holdState = { held: true, confirmedBy: b.site || "marketplace" };
      return json(res, 200, { held: true, confirmedBy: holdState.confirmedBy,
        note: "Synthetic hold recorded after explicit confirmation." });
    }
    if (url.pathname === "/receipt") // exactly what peers received — minimised only
      return json(res, 200, { shared: net.sharedSignals, hold: holdState,
        never_shared: ["raw device ID", "raw beneficiary", "exact amount", "account details"] });
    if (url.pathname === "/ask" && req.method === "POST") {
      const b = await body(req);
      const r = net.ask(String(b.problem || "Customer locked out after password reset cannot log in"));
      return json(res, 200, { verdict: r.verdict, answer: r.answer, court: r.trace.court, why: r.trace.why });
    }
    if (url.pathname === "/task" && req.method === "POST") {
      const b = await body(req);
      if (b.action === "start") { net.startTask("bank", "Investigate ring", ["collect signals", "link entities", "hold cash-out", "write evidence trail"]); return json(res, 200, { started: true, owner: "bank" }); }
      if (b.action === "complete") { net.completeStep(b.step, b.note); return json(res, 200, { completed: b.step }); }
      if (b.action === "kill") return json(res, 200, net.killSite(b.site || "bank"));
      if (b.action === "resume") { const r = net.resumeTask(b.site || "wallet"); return json(res, 200, { resumed: r.resumed, remaining: r.remaining, alreadyTried: r.alreadyTried }); }
      return json(res, 400, { error: "unknown task action" });
    }
    if (url.pathname === "/trace") return json(res, 200, { traces: net.traces });
    // Evidence export: deterministic replay + privacy receipt, JSON or readable.
    if (url.pathname === "/export.json") return json(res, 200, net.exportEvidence({ hold: holdState }));
    if (url.pathname === "/export.txt") {
      cors(res);
      res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end(net.formatEvidenceText(net.exportEvidence({ hold: holdState })));
    }
    return json(res, 404, { error: "not found" });
  };
}

function sitePage(siteId, courtOrigin, origins) {
  const s = SITES[siteId];
  const links = Object.entries(origins).map(([id, o]) =>
    id === siteId ? `<strong>${SITES[id].label} (this origin)</strong>` : `<a href="${o}">${SITES[id].label}</a>`).join(" · ");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>Remember Together — ${s.label}</title>
<style>body{font-family:system-ui;max-width:720px;margin:2rem auto;padding:0 1rem;line-height:1.5}
.card{border:1px solid #8884;border-radius:12px;padding:1rem;margin:1rem 0}
#confirm{display:none;border:2px solid #c0392b}button{padding:.5rem 1rem;border-radius:8px;cursor:pointer}
pre{white-space:pre-wrap;background:#8881;padding:.75rem;border-radius:8px}small{opacity:.75}</style></head>
<body><h1>${s.label}</h1>
<p><strong>No single website saw enough to act.</strong> ${s.blurb}</p>
<p>${links}</p>
<div class="card"><label><input type="checkbox" id="consent" checked>
 Consent: share only hashed device/beneficiary signals + amount band with peer sites
 (never raw identity or exact amount)</label><br><br>
<button id="run">Run this site's fragment (${s.fragment.type}, synthetic)</button>
<button id="receiptBtn">Privacy receipt</button>
<button id="courtBtn">Ask Memory Court</button>
<button id="exportBtn">Evidence export (readable)</button>
<pre id="out">Waiting. Run bank → wallet → marketplace (separate origins) and watch the third fragment.</pre></div>
<div class="card" id="confirm"><h2>Confirm irreversible action</h2>
<p>Cross-site evidence links bank, wallet and marketplace. Hold this cash-out?
Detection alone does not execute the hold — your confirmation does.</p>
<button id="holdBtn">Confirm hold</button> <button id="declineBtn">Decline</button></div>
<small>Local three-origin demo of the Remember Together engine. Synthetic data only.
Built with AI assistance, disclosed. Not the official agentic-web runtime;
spec conformance is not claimed (validator pending).</small>
<script>
const COURT = ${JSON.stringify(courtOrigin)}, SITE = ${JSON.stringify(siteId)};
const out = document.getElementById('out');
const show = (label, obj) => out.textContent = label + '\\n' + JSON.stringify(obj, null, 2);
async function post(path, payload) {
  const r = await fetch(COURT + path, { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(payload) });
  return { status: r.status, data: await r.json() };
}
document.getElementById('run').onclick = async () => {
  const consent = document.getElementById('consent').checked;
  const { data } = await post('/ingest', { site: SITE, type: ${JSON.stringify(s.fragment.type)},
    amount: ${s.fragment.amount}, consent });
  show('Fragment verdict (court called cross-origin from this page):', data);
  if (data.hold_requires_confirmation) document.getElementById('confirm').style.display = 'block';
};
document.getElementById('holdBtn').onclick = async () => {
  const { data } = await post('/hold', { site: SITE, confirmed: true });
  document.getElementById('confirm').style.display = 'none';
  show('Hold executed after confirmation:', data);
};
document.getElementById('declineBtn').onclick = () => {
  document.getElementById('confirm').style.display = 'none';
  out.textContent = 'Hold declined by human. Detection recorded; nothing executed.';
};
document.getElementById('receiptBtn').onclick = async () =>
  show('Privacy receipt — exactly what peers received:', await (await fetch(COURT + '/receipt')).json());
document.getElementById('courtBtn').onclick = async () =>
  show('Memory Court:', (await post('/ask', {})).data);
document.getElementById('exportBtn').onclick = async () =>
  out.textContent = await (await fetch(COURT + '/export.txt')).text();
</script></body></html>`;
}

function start(ports) {
  ports = ports || {};
  const court = http.createServer(courtHandler());
  const servers = { court };
  const origins = {};
  return new Promise((resolve) => {
    court.listen(ports.court ?? COURT_PORT, "127.0.0.1", () => {
      const courtOrigin = `http://127.0.0.1:${court.address().port}`;
      let pending = Object.keys(SITES).length;
      for (const id of Object.keys(SITES)) {
        const srv = http.createServer((req, res) => {
          const url = new URL(req.url, "http://site");
          if (url.pathname === "/health") return json(res, 200, { ok: true, site: id, origin_role: "independent agentic website (local demo)" });
          if (url.pathname === "/agent-manifest.draft.json") return json(res, 200, {
            name: `remember-together-${id}`, version: "0.3.0-draft", site: id,
            actions: ["ingest_event", "ask_memory_court", "hold_transaction (irreversible, confirmation required)", "resume_task"],
            llm: { mode: "bring-your-own-key", note: "Deterministic no-key path works; host pays no inference." },
            spec_note: "DRAFT — must be regenerated with official build_network tooling and pass the official validator before any conformance claim." });
          res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
          res.end(sitePage(id, courtOrigin, origins));
        });
        servers[id] = srv;
        srv.listen(ports[id] ?? SITES[id].port, "127.0.0.1", () => {
          origins[id] = `http://127.0.0.1:${srv.address().port}`;
          if (--pending === 0) resolve({ servers, origins, courtOrigin,
            close: () => Object.values(servers).forEach((s) => s.close()) });
        });
      }
    });
  });
}

if (require.main === module) {
  start().then(({ origins, courtOrigin }) => {
    console.log("Remember Together — local three-origin demo (synthetic, no conformance claimed)");
    console.log("  court (shared governed memory):", courtOrigin);
    for (const [id, o] of Object.entries(origins)) console.log(`  ${id}: ${o}`);
    console.log("Open bank, run fragment; then wallet; then marketplace → HOLD + confirmation card.");
  });
}
module.exports = { start, SITES };
