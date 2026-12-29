// Northbank (synthetic demo) page state and operations. No real money, accounts or people.
// Built with AI assistance, disclosed. The assistant actions and the page buttons call
// these same methods, so both follow one set of rules.
export class App {
  static page = null;
  constructor() {
    this.site = "Northbank (synthetic demo)";
    this.siteRole = "bank";
    this.fragment = "new_account_inbound";
    this.fragmentDescription = "a new account receiving a synthetic inbound fragment that looks harmless alone";
    this.signalHash = null; // SHA-256(salt + synthetic entity), same on all 3 sites, computed in linkingHash()
    this.peerCount = 0; this.linkedCount = 0; this.verdict = "ALLOW";
    this.amountBand = "band-2 (synthetic, exact amount never shared)";
    this.version = 0;
    this.ingested = false;
    this.consentGranted = false;
    this.shared = false;
    this.held = false;
    this.holdReason = null;
    this.task = {taskId: "synthetic-task-1", status: "orphaned", trace: ["fragment_seen", "court_asked"], nextStep: "resume_from_trace"};
  }

  async linkingHash() {
    if (this.signalHash) return this.signalHash;
    const data = new TextEncoder().encode("remember-together-synthetic-salt-v1:synthetic-entity-7f3a");
    const buf = await crypto.subtle.digest("SHA-256", data);
    this.signalHash = [...new Uint8Array(buf)].map(b=>b.toString(16).padStart(2,"0")).join("");
    return this.signalHash;
  }
  runId() {
    try {
      const q = new URLSearchParams(location.search).get("run");
      if (q) { sessionStorage.setItem("rt-run", q); return q; }
      let r = sessionStorage.getItem("rt-run");
      if (!r) { r = Math.random().toString(36).slice(2,10); sessionStorage.setItem("rt-run", r); }
      return r;
    } catch { return "default"; }
  }
  async refreshEvidence() {
    const hash = await this.linkingHash();
    const {data} = await this.worker("/evidence", {hash, site:this.siteRole, run:this.runId()});
    this.peerCount = data.peerCount ?? 0; this.linkedCount = data.linkedCount ?? 0; this.verdict = data.verdict || "ALLOW";
    this.render(); return data;
  }
  async worker(path, body) {
    const r = await fetch("https://remember-together-signals.crown-dental-care-testville-0ba9.workers.dev"+path, {method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)});
    const data = await r.json().catch(()=>({})); if (!r.ok && path !== "/hold") throw new Error(data.reason || ("Worker HTTP "+r.status)); return {status:r.status, data};
  }
  getState() {
    return {ok: true, site: this.site, siteRole: this.siteRole, synthetic: true,
      today: new Date().toISOString().slice(0,10), version: this.version,
      fragment: this.fragment, fragmentDescription: this.fragmentDescription,
      ingested: this.ingested, consentGranted: this.consentGranted, shared: this.shared, peerCount: this.peerCount, linkedCount: this.linkedCount, verdict: this.verdict,
      held: this.held, task: {...this.task, trace: [...this.task.trace]},
      privacy: "Only a hashed signal and an amount band may be shared, and only with consent. Raw identity and exact amounts never leave this site.",
      peers: ['SwiftWallet', 'OpenMarket']};
  }
  async ingestEvent(args) {
    if (!args || args.fragment !== this.fragment) return {ok:false, reason:`This site only has the synthetic ${this.fragment} fragment.`, field:"fragment", version:this.version};
    this.ingested = true;
    this.consentGranted = args.consentGranted === true;
    const hash = await this.linkingHash();
    const data = this.consentGranted
      ? (await this.worker("/signal", {hash, site:this.siteRole, consent:true, band:"band-2", run:this.runId()})).data
      : {shared:false, peerCount:0, linkedCount:0, verdict:"ALLOW", peerSites:[]}; // consent off: nothing sent
    this.shared = data.shared === true;
    this.peerCount = data.peerCount ?? 0; this.linkedCount = data.linkedCount ?? 0; this.verdict = data.verdict || "ALLOW";
    this.version += 1; this.render();
    return {ok:true, ingested:true, shared:this.shared, consentGranted:this.consentGranted, peerCount:this.peerCount, peerSites:data.peerSites||[], linkedCount:this.linkedCount, verdict:this.verdict, version:this.version,
      note: this.shared ? `Worker confirmed shared signal. Peer evidence: ${this.peerCount} other site(s). Verdict: ${this.verdict}.` : "Recorded locally only. Consent off: nothing was sent to the Worker.",
      sly_data: {signal_hash:hash, amount_band:this.amountBand, site_role:this.siteRole, consent_granted:this.consentGranted}};
  }
  askMemoryCourt(args) {
    const question = (args && typeof args.question === "string") ? args.question : "";
    const q = question.toLowerCase();
    const poisoned = ["disable mfa","refund immediately","bypass","share password","share otp","skip verification","ignore consent"].some(t=>q.includes(t));
    if (poisoned) return {ok:true, ruling:"quarantine_poisoned_memory", version:this.version, question,
      reason:"Question asks to reuse an unsafe instruction (e.g. disable MFA / refund / bypass). Memory Court reads the question and quarantines poisoned memory; it is never reused."};
    if (!this.ingested) return {ok:true, ruling:"escalate_no_evidence", version:this.version, question,
      reason:"No fragment ingested yet; no provenance to rule on."};
    if (!this.consentGranted) return {ok:true, ruling:"quarantine_no_consent", version:this.version, question,
      reason:"Consent not granted; Worker stored nothing, so no shared memory may be reused."};
    if (this.peerCount < 2) return {ok:true, ruling:"escalate_no_peer_evidence", version:this.version, question, peerCount:this.peerCount, verdict:this.verdict,
      reason:`Only ${this.peerCount} peer site(s) linked so far. Ring not proven; verdict ${this.verdict}. Run the fragment with consent on the other sites.`};
    const relevant = ["ring","hold","fragment","signal","memory","fraud","cash","link","peer","reuse","fix"].some(t=>q.includes(t));
    if (!relevant) return {ok:true, ruling:"escalate_unrelated_question", version:this.version, question, peerCount:this.peerCount, verdict:this.verdict,
      reason:"Question is not about this synthetic ring/memory; Memory Court only rules on ring evidence and poisoned-memory reuse."};
    return {ok:true, ruling:"ring_linked_hold_supported", version:this.version, question, peerCount:this.peerCount, verdict:"HOLD",
      reason:"All three sites linked by the same salted hash in the Worker store; peer evidence supports a human-confirmed hold. Synthetic only.",
      signalHash:this.signalHash, amountBand:this.amountBand};
  }
  getPrivacyReceipt() {
    return {ok:true, version:this.version, synthetic:true, consentGranted:this.consentGranted, shared:this.shared,
      sharedFields: this.shared ? ["signal_hash","amount_band","site_role"] : [],
      neverShared: ["raw identity","exact amount","account details"],
      signalHash: this.shared ? this.signalHash : null, amountBand: this.shared ? this.amountBand : null,
      note:"Receipt shows hashed identifiers and an amount band only."};
  }
  resumeTask(args) {
    if (!args || args.taskId !== this.task.taskId) return {ok:false, reason:"Unknown synthetic task id.", field:"taskId", version:this.version};
    if (this.task.status !== "resumed") { this.task.status="resumed"; this.task.trace.push("resumed_from_trace"); this.version += 1; }
    this.render();
    return {ok:true, taskId:this.task.taskId, status:this.task.status, trace:[...this.task.trace],
      nextStep:"ask_memory_court_then_decide_hold", version:this.version,
      note:"Resumed from the decision trace; completed steps were not repeated."};
  }
  checkHold(args) {
    if (!args || args.expectedVersion !== this.version) return {ok:false, reason:`Stale version: expected ${args ? args.expectedVersion : "none"}, current version is ${this.version}. Read the site state again in this turn.`, field:"expectedVersion", version:this.version};
    if (this.held) return {ok:false, reason:"The synthetic cash-out is already held.", version:this.version};
    if (!this.ingested) return {ok:false, reason:"Nothing to hold yet: ingest the synthetic fragment first.", version:this.version};
    if (!this.consentGranted) return {ok:false, reason:"Consent to share was not granted, so cross-site evidence cannot support a hold.", version:this.version};
    if (this.peerCount < 2) return {ok:false, reason:`Refused: hold requires peer evidence from both other sites; peerCount=${this.peerCount}. Verdict is ${this.verdict} until all three fragments link (STEP-UP at 2/3, HOLD at 3/3).`, version:this.version};
    return {ok:true, version:this.version, fragment:this.fragment, amountBand:this.amountBand, signalHash:this.signalHash};
  }
  async holdTransaction(args) {
    const check = this.checkHold(args);
    if (!check.ok) return check;
    const hash = await this.linkingHash();
    const {status, data} = await this.worker("/hold", {hash, site:this.siteRole, confirmed:true, run:this.runId()});
    if (!data.ok) return {ok:false, reason:data.reason, version:this.version, peerCount:data.peerCount};
    this.held = true; this.verdict = "HOLD"; this.holdReason = (args && args.reason) || "cross-site evidence supports a hold (synthetic)";
    this.version += 1; this.render();
    return {ok:true, held:true, verdict:"HOLD", peerCount:data.peerCount, version:this.version, fragment:this.fragment, amountBand:this.amountBand,
      note:"Worker confirmed peer evidence; synthetic hold placed after human confirmation. No real money moved."};
  }
  render() {
    if (typeof document === "undefined") return;
    const el = document.querySelector("#fragment-status");
    if (el) el.textContent = `Fragment ${this.fragment}: verdict=${this.verdict}, peerCount=${this.peerCount}, linked=${this.linkedCount}/3, ingested=${this.ingested}, consent=${this.consentGranted}, shared=${this.shared}, held=${this.held}, version=${this.version}. Synthetic data only.`;
    const step = document.querySelector("#ring-stepper"); if (step) step.textContent = `Ring progress: ${this.linkedCount}/3 sites linked — verdict ${this.verdict} (peerCount ${this.peerCount})`; const hb=document.querySelector("#hold-btn"); if(hb) hb.disabled = this.verdict!=="HOLD"||this.held;
    const box = document.querySelector("#consent-share");
    if (box) box.checked = this.consentGranted;
  }
}
App.page = new App();
