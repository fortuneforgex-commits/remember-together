// Court -> Meko wiring for Remember Together (ContextCon caps 1,2,4,5,6).
//
// Deterministic local engine decides every verdict; Meko is the governed
// store / retrieval / trace layer the verdicts round-trip through. Behind a
// fallback flag: disabled, keyless, or any Meko failure => local engine
// answer stands, response is labelled meko.mode="fallback-local" (never
// silently). Consent-off => no memory_add, nothing promoted (cap 2 contrast).
// Only minimised signals (hashed ids + amount band) ever leave the court.
// Synthetic data only. Meko LIVE-VERIFIED 27 Dec 2026 (smoke-bfeaa73f,
// caps 1,2,4,5,6); court wiring itself remains mock-tested offline.
import { createRequire } from 'node:module';
import { dig } from './meko-client.js';
const { createNetwork } = createRequire(import.meta.url)('../never-twice/runtime.js');

const tokens = s => Math.max(1, Math.ceil(String(s).length / 4));
const band = a => (a >= 10000 ? '>=10k' : a >= 1000 ? '1k-10k' : '<1k');

export class CourtMeko {
  constructor({ meko = null, enabled = false, runId = 'run-local', network = null } = {}) {
    this.net = network || createNetwork();
    this.meko = meko; this.enabled = !!(enabled && meko); this.runId = runId;
    this.conversations = {}; this.memoryIds = []; this.promoted = false;
    this.holdState = { held: false, confirmedBy: null }; this.ready = null;
  }
  async _ensureInit() {
    if (!this.ready) this.ready = this.meko.init();
    return this.ready;
  }
  async _conversation(agent, title) {
    if (!this.conversations[agent]) {
      const r = await this.meko.conversation(agent, this.runId, title);
      this.conversations[agent] = dig(r, ['conversation_id', 'id']) || `${this.runId}-${agent}`;
    }
    return this.conversations[agent];
  }
  // Wrap a Meko side-effect: failure degrades to labelled fallback, never
  // changes the deterministic verdict, never throws into the judge path.
  async _side(fn, label, out) {
    if (!this.enabled) { out.mode = 'fallback-local'; return; }
    try { await this._ensureInit(); await fn(); out.mode = 'meko-live-path'; }
    catch (e) { out.mode = 'fallback-local'; out.error = `${label}: ${String(e.message || e).slice(0, 160)}`; }
  }

  // Court /ingest: fragment -> conversation+turn (cap 1+6); consent ->
  // private memory_add of minimised signal (cap 2); ring HOLD -> promote
  // the linked signal memories + knowledge citation (cap 2 shared, cap 4).
  async ingest(site, event, consent) {
    const r = this.net.ingestEvent(site, event, consent === true);
    const meko = {};
    const signal = consent === true ? this.net.sharedSignals[this.net.sharedSignals.length - 1] : null;
    await this._side(async () => {
      const agent = `${site}-agent`;
      const cid = await this._conversation(agent, `${site} fragment intake (${this.runId})`);
      meko.conversation_id = cid;
      await this.meko.turn(cid,
        JSON.stringify({ run: this.runId, site, type: event.type, amount_band: band(event.amount),
          consent: consent === true, signal }),
        r.verdict,
        `local risk ${r.localRisk} (${r.localVerdict}); network risk ${r.networkRisk}; link basis ${r.linkBasis}; sites ${r.sitesInvolved.join(',') || 'none'}`,
        ['ingest fragment', 'minimise signal', 'link across sites', 'verdict'],
        `${this.runId}-${site}-${event.type}`);
      if (signal) {
        const m = await this.meko.memoryAdd(cid, agent,
          `SIGNAL ${this.runId} site=${site} type=${signal.type} device=${signal.device} beneficiary=${signal.beneficiary} amount_band=${signal.amount_band}`);
        const mid = dig(m, ['memory_id', 'id']);
        if (mid) { this.memoryIds.push(mid); meko.memory_id = mid; }
      }
      if (r.verdict.startsWith('HOLD') && this.memoryIds.length && !this.promoted) {
        await this.meko.promote(this.memoryIds.slice());
        this.promoted = true; meko.promoted_memory_ids = this.memoryIds.slice();
        const kb = await this.meko.kbSearch('ring threshold hold confirmation minimised signal');
        meko.rule_citation = String(dig(kb, ['text', 'content', 'chunk', 'snippet']) || '').slice(0, 300) || null;
      }
      await this.meko.track(cid, tokens(JSON.stringify(r.trace))); // court-side count, no LLM
    }, 'ingest', meko);
    return { site, localVerdict: r.localVerdict, networkRisk: r.networkRisk, verdict: r.verdict,
      sitesInvolved: r.sitesInvolved, linkBasis: r.linkBasis,
      hold_requires_confirmation: r.verdict.startsWith('HOLD') && !this.holdState.held,
      why: r.trace.why, meko };
  }

  // Court /ask: Memory Court ruling locally; knowledge citation + ruling
  // persisted as court memory/turn (caps 4, 2, 6). Quarantined poison is
  // recorded as a ruling, never promoted.
  async ask(problem) {
    const p = String(problem || 'Customer locked out after password reset cannot log in');
    const r = this.net.ask(p);
    const meko = {};
    await this._side(async () => {
      const cid = await this._conversation('court-agent', `Memory Court (${this.runId})`);
      meko.conversation_id = cid;
      const kb = await this.meko.kbSearch('memory court quarantine stale low trust MFA policy');
      meko.rule_citation = String(dig(kb, ['text', 'content', 'chunk', 'snippet']) || '').slice(0, 300) || null;
      await this.meko.turn(cid, p, `${r.verdict}: ${r.answer}`, r.trace.why,
        ['search memory', 'court ruling on provenance/freshness/trust', 'reuse or refuse'],
        `${this.runId}-court-ask-${this.net.traces.length}`);
      const m = await this.meko.memoryAdd(cid, 'court-agent',
        `RULING ${this.runId} verdict=${r.verdict} problem="${p.slice(0, 120)}" court=${r.trace.court.map(c => `${c.id}=${c.ruling}`).join(',')}`);
      meko.memory_id = dig(m, ['memory_id', 'id']) || null;
      await this.meko.track(cid, r.trace.tokens_sent);
    }, 'ask', meko);
    return { verdict: r.verdict, answer: r.answer, court: r.trace.court, why: r.trace.why, meko };
  }

  // Court /hold: confirmation gate unchanged; on confirm, evidence pack ->
  // artifact_put (cap 5), hash returned for portal cross-check.
  async hold({ confirmed, site = 'marketplace' } = {}) {
    if (confirmed !== true)
      return { held: false, error: 'confirmation required: show the consent/confirmation card first',
        meko: { mode: this.enabled ? 'meko-live-path' : 'fallback-local' } };
    this.holdState = { held: true, confirmedBy: site };
    const evidence = this.net.exportEvidence({ hold: this.holdState });
    const meko = {};
    await this._side(async () => {
      const cid = await this._conversation('court-agent', `Memory Court (${this.runId})`);
      const put = await this.meko.artifactPut(JSON.stringify(evidence));
      meko.artifact_hash = dig(put, ['content_hash', 'hash', 'id']) || null;
      await this.meko.turn(cid, 'hold confirmed by human', `HOLD executed; evidence artifact ${meko.artifact_hash}`,
        'Detection alone never executes the hold; explicit human confirmation did.',
        ['confirm hold', 'export evidence', 'artifact_put'], `${this.runId}-court-hold`);
      await this.meko.track(cid, tokens(JSON.stringify(evidence)));
    }, 'hold', meko);
    return { held: true, confirmedBy: site,
      note: 'Synthetic hold recorded after explicit confirmation.', evidence, meko };
  }
}
export const courtFromEnv = (env = process.env, MekoClass) => {
  // Fallback flag: MEKO_ENABLED=1 AND a key must both be present.
  const enabled = env.MEKO_ENABLED === '1' && !!env.MEKO_API_KEY;
  return new CourtMeko({ enabled,
    meko: enabled && MekoClass ? new MekoClass({ apiKey: env.MEKO_API_KEY, datapackId: env.MEKO_DATAPACK_ID }) : null,
    runId: env.RUN_ID || 'run-local' });
};
