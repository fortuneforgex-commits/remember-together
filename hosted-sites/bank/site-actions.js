// Registers Northbank (synthetic demo) operations with the agent runtime.
// Only names in actions.agentTools become website_<name> tools. Business rules live in app.js.
import { App } from "./app.js";
class SiteActions {
  static registerActions(actions) {
    actions.register(SiteActions.getSiteStateAction());
    actions.register(SiteActions.ingestEventAction());
    actions.register(SiteActions.askMemoryCourtAction());
    actions.register(SiteActions.getPrivacyReceiptAction());
    actions.register(SiteActions.resumeTaskAction());
    actions.register(SiteActions.holdTransactionAction());
  }
  static getSiteStateAction() { return {
    name:"get_site_state", effect:"read",
    description:"Read this synthetic site's current state: its fragment, whether it was ingested, consent and sharing status, hold status, task trace and the current version. Call it before answering about this site, and again in the turn before a hold so expectedVersion is current. Changes nothing.",
    inputSchema:{type:"object",properties:{},additionalProperties:false},
    execute:() => App.page.getState() }; }
  static ingestEventAction() { return {
    name:"ingest_event", effect:"write",
    description:"Ingest this site's one synthetic fragment. Call only when the visitor asks to run it. A minimised signal (hashed identifier and amount band only, private sly_data the model never sees) is shared only when consentGranted is true; without consent it is recorded locally and nothing is shared. Returns the updated state and version. No real money or accounts are involved.",
    inputSchema:{type:"object",additionalProperties:false,required:["fragment","consentGranted"],properties:{
      fragment:{type:"string",enum:["new_account_inbound"],description:"The synthetic fragment id from website_get_site_state."},
      consentGranted:{type:"boolean",default:false,description:"True only when the visitor consented to share a hashed signal and amount band with peer sites."}}},
    slyData:{reads:[],writes:["signal_hash","amount_band","site_role","consent_granted"]},
    execute:(args) => App.page.ingestEvent(args) }; }
  static askMemoryCourtAction() { return {
    name:"ask_memory_court", effect:"read",
    description:"Ask the Memory Court whether a remembered fix is safe to reuse. It rules on provenance, freshness, trust and conflict from this site's ingested synthetic fragment and consent state, quarantining stale or unprovenanced memory and escalating conflicts. Changes nothing. Call after website_ingest_event.",
    inputSchema:{type:"object",additionalProperties:false,required:["question"],properties:{
      question:{type:"string",minLength:1,maxLength:300,description:"The memory question to rule on, with no names or account details."}}},
    slyData:{reads:["signal_hash","amount_band"],writes:[]},
    execute:(args) => App.page.askMemoryCourt(args) }; }
  static getPrivacyReceiptAction() { return {
    name:"get_privacy_receipt", effect:"read",
    description:"Read the privacy receipt: exactly which minimised fields were shared (hashed identifier and amount band only), consent status, and what is never shared. Changes nothing.",
    inputSchema:{type:"object",additionalProperties:false,properties:{}},
    execute:() => App.page.getPrivacyReceipt() }; }
  static resumeTaskAction() { return {
    name:"resume_task", effect:"write",
    description:"Resume the orphaned synthetic investigation task from its decision trace without repeating completed steps. Call only when the visitor asks to resume it. Returns the trace and version.",
    inputSchema:{type:"object",additionalProperties:false,required:["taskId"],properties:{
      taskId:{type:"string",enum:["synthetic-task-1"],description:"The synthetic task id from website_get_site_state."}}},
    execute:(args) => App.page.resumeTask(args) }; }
  static holdTransactionAction() { return {
    name:"hold_transaction", effect:"irreversible",
    description:"Hold the synthetic cash-out. This cannot be undone on this page and the browser asks the visitor to confirm before it runs; do not ask for that confirmation in chat. In the turn you call it, first call website_get_site_state and pass its current version as expectedVersion. The site refuses a stale version, no ingested fragment, or missing consent. Detection alone never executes a hold. No real money moves.",
    inputSchema:{type:"object",additionalProperties:false,required:["expectedVersion"],properties:{
      expectedVersion:{type:"integer",minimum:0,default:0,description:"The latest version in this turn, from website_get_site_state or a write after it."},
      reason:{type:"string",maxLength:200,description:"Short reason the cross-site evidence supports a hold, with no personal details."}}},
    execute:(args) => App.page.holdTransaction(args) }; }
}
export const registerActions = SiteActions.registerActions;
