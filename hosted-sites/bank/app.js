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
    this.signalHash = "synthetic-hash-7f3a-bank";
    this.amountBand = "band-2 (synthetic, exact amount never shared)";
    this.version = 0;
    this.ingested = false;
    this.consentGranted = false;
    this.shared = false;
    this.held = false;
    this.holdReason = null;
    this.task = {taskId: "synthetic-task-1", status: "orphaned", trace: ["fragment_seen", "court_asked"], nextStep: "resume_from_trace"};
  }
  getState() {
    return {ok: true, site: this.site, siteRole: this.siteRole, synthetic: true,
      today: new Date().toISOString().slice(0,10), version: this.version,
      fragment: this.fragment, fragmentDescription: this.fragmentDescription,
      ingested: this.ingested, consentGranted: this.consentGranted, shared: this.shared,
      held: this.held, task: {...this.task, trace: [...this.task.trace]},
      privacy: "Only a hashed signal and an amount band may be shared, and only with consent. Raw identity and exact amounts never leave this site.",
      peers: ['SwiftWallet', 'OpenMarket']};
  }
  ingestEvent(args) {
    if (!args || args.fragment !== this.fragment) return {ok:false, reason:`This site only has the synthetic ${this.fragment} fragment.`, field:"fragment", version:this.version};
    this.ingested = true;
    this.consentGranted = args.consentGranted === true;
    this.shared = this.consentGranted;
    this.version += 1;
    this.render();
    return {ok:true, ingested:true, shared:this.shared, consentGranted:this.consentGranted, version:this.version,
      note: this.shared ? "Minimised signal ready to share: hashed identifier and amount band only." : "Recorded locally only. Without consent nothing is shared and the cross-site ring cannot be seen.",
      sly_data: {signal_hash:this.signalHash, amount_band:this.amountBand, site_role:this.siteRole, consent_granted:this.consentGranted}};
  }
  askMemoryCourt(args) {
    const question = (args && typeof args.question === "string") ? args.question : "";
    if (!this.ingested) return {ok:true, ruling:"escalate_no_evidence", version:this.version,
      reason:"No fragment has been ingested on this site yet, so the Memory Court has no provenance to rule on. Ingest the synthetic fragment first.", question};
    if (!this.consentGranted) return {ok:true, ruling:"quarantine_no_consent", version:this.version,
      reason:"Consent to share was not granted, so no shared memory may be reused across sites. The local fragment alone cannot show the ring.", question};
    return {ok:true, ruling:"reuse_verified_fix", version:this.version,
      reason:"Synthetic provenance check passed: hashed signal and amount band match the remembered pattern, freshness is current in this demo, and no trusted memory conflicts. Stale or unprovenanced memories would be quarantined; conflicting trusted memories would be escalated to the visitor.",
      signalHash:this.signalHash, amountBand:this.amountBand, question};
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
    return {ok:true, version:this.version, fragment:this.fragment, amountBand:this.amountBand, signalHash:this.signalHash};
  }
  holdTransaction(args) {
    const check = this.checkHold(args);
    if (!check.ok) return check;
    this.held = true; this.holdReason = (args && args.reason) || "cross-site evidence supports a hold (synthetic)";
    this.version += 1; this.render();
    return {ok:true, held:true, version:this.version, fragment:this.fragment, amountBand:this.amountBand,
      note:"Synthetic hold placed after human confirmation. No real money moved."};
  }
  render() {
    if (typeof document === "undefined") return;
    const el = document.querySelector("#fragment-status");
    if (el) el.textContent = `Fragment ${this.fragment}: ingested=${this.ingested}, consent=${this.consentGranted}, shared=${this.shared}, held=${this.held}, version=${this.version}. Synthetic data only.`;
    const box = document.querySelector("#consent-share");
    if (box) box.checked = this.consentGranted;
  }
}
App.page = new App();
