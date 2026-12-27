// Offline mock test for court->Meko wiring. Synthetic, no key, no quota.
// Run: node court-meko.test.mjs   (mock PASS is never a live claim)
import assert from 'node:assert';
import { CourtMeko } from './court-meko.js';

function fakeMeko(failOn = null) {
  const calls = [];
  const rec = name => async (...a) => {
    calls.push([name, a]);
    if (name === failOn) throw new Error('simulated meko outage');
    if (name === 'conversation') return { conversation_id: 'c-' + a[0] };
    if (name === 'memoryAdd') return { memory_id: 'm' + calls.filter(c => c[0] === 'memoryAdd').length };
    if (name === 'kbSearch') return { results: [{ text: 'HOLD requires both identifiers or cash-out link' }] };
    if (name === 'artifactPut') return { content_hash: 'deadbeef' };
    return { ok: true };
  };
  return { calls, init: rec('init'), conversation: rec('conversation'), turn: rec('turn'),
    memoryAdd: rec('memoryAdd'), promote: rec('promote'), kbSearch: rec('kbSearch'),
    artifactPut: rec('artifactPut'), track: rec('track') };
}
const frag = t => ({ type: t, device: 'device-42', beneficiary: 'ben-7', amount: 900 });

// 1. Fallback flag OFF: local verdicts, zero Meko calls, labelled fallback.
{
  const m = fakeMeko(); const court = new CourtMeko({ meko: m, enabled: false, runId: 't1' });
  const r = await court.ingest('bank', frag('new_account_inbound'), true);
  assert.equal(r.meko.mode, 'fallback-local'); assert.equal(m.calls.length, 0);
}
// 2. Enabled, consent ON: ALLOW/ALLOW/HOLD, 3 private memories, promote once
//    at ring link, citation, no raw ids in any Meko payload.
{
  const m = fakeMeko(); const court = new CourtMeko({ meko: m, enabled: true, runId: 't2' });
  const a = await court.ingest('bank', frag('new_account_inbound'), true);
  const b = await court.ingest('wallet', frag('forward_funds'), true);
  const c = await court.ingest('marketplace', frag('cash_out'), true);
  assert.ok(a.verdict.startsWith('ALLOW') && b.verdict.startsWith('ALLOW'));
  assert.ok(c.verdict.startsWith('HOLD') && c.hold_requires_confirmation);
  assert.equal(c.meko.mode, 'meko-live-path');
  assert.deepEqual(c.meko.promoted_memory_ids, ['m1', 'm2', 'm3']);
  assert.ok(c.meko.rule_citation.includes('HOLD requires'));
  const payload = JSON.stringify(m.calls);
  assert.ok(!payload.includes('device-42') && !payload.includes('ben-7') && !payload.includes('"amount":900'),
    'raw id / exact amount leaked to Meko');
  // ask: court ruling persisted + citation; hold gate + artifact.
  const ask = await court.ask('Customer locked out after password reset cannot log in');
  assert.equal(ask.verdict, 'REUSED_AFTER_COURT'); assert.ok(ask.meko.rule_citation);
  const refused = await court.hold({ confirmed: false });
  assert.equal(refused.held, false);
  const held = await court.hold({ confirmed: true, site: 'marketplace' });
  assert.equal(held.held, true); assert.equal(held.meko.artifact_hash, 'deadbeef');
  const names = m.calls.map(x => x[0]);
  for (const n of ['conversation', 'turn', 'memoryAdd', 'promote', 'kbSearch', 'artifactPut', 'track'])
    assert.ok(names.includes(n), 'missing meko call ' + n);
}
// 3. Consent OFF: no memory_add, no promote, no HOLD.
{
  const m = fakeMeko(); const court = new CourtMeko({ meko: m, enabled: true, runId: 't3' });
  await court.ingest('bank', frag('new_account_inbound'), false);
  await court.ingest('wallet', frag('forward_funds'), false);
  const c = await court.ingest('marketplace', frag('cash_out'), false);
  assert.ok(!c.verdict.startsWith('HOLD'));
  assert.ok(!m.calls.some(x => x[0] === 'memoryAdd' || x[0] === 'promote'));
}
// 4. Meko outage mid-ingest: verdict unchanged, labelled fallback + error.
{
  const m = fakeMeko('turn'); const court = new CourtMeko({ meko: m, enabled: true, runId: 't4' });
  const r = await court.ingest('bank', frag('new_account_inbound'), true);
  assert.ok(r.verdict.startsWith('ALLOW'));
  assert.equal(r.meko.mode, 'fallback-local'); assert.ok(r.meko.error.includes('ingest'));
}
console.log('COURT-MEKO MOCK PASS fallback/consent/promote/citation/hold-artifact/outage (mock only, not live)');
