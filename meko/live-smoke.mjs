// LIVE Meko smoke — quota-budgeted, stop at first failure.
// One command, the moment the key exists in secure storage:
//   MEKO_API_KEY=<injected from secure storage, never typed into a file>
//   MEKO_DATAPACK_ID=<id, not secret>  node meko/live-smoke.mjs
// Optional: MEKO_CREATE_DATAPACK=1  create datapack "remember-together" if
//           absent (lifetime-capped on free tier — deliberate opt-in only).
//           MEKO_UPLOAD_RULES=1     also upload court-rules.md (cap 4) and
//           poll indexing (bounded); default off to save quota on first run.
// The key is read from env only and is NEVER printed or logged. Output is
// step names + pass/fail + local quota estimate only (no payloads, no ids
// beyond datapack_id which is not secret). Budget: ~4 turns, ~3 searches,
// 1 memory add per run — far under the <=50 turns / <=100 searches day cap.
// PASS here is the first moment caps may be called live; mock != live.
import { readFileSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { Meko, dig } from './meko-client.js';

const key = process.env.MEKO_API_KEY;
if (!key) { console.error('SMOKE BLOCKED: MEKO_API_KEY not in env (inject from secure storage; never paste into chat/files)'); process.exit(2); }
const run = 'smoke-' + randomUUID().slice(0, 8);
const marker = `RT-SMOKE-${run}`; // unique searchable token, synthetic
const meko = new Meko({ apiKey: key, datapackId: process.env.MEKO_DATAPACK_ID || null });
let step = 'init';
const done = [];
const ok = name => { done.push(name); console.log(`PASS ${name}  quota=${JSON.stringify(meko.quota)}`); };
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

try {
  step = 'init'; await meko.init(); ok(step);

  step = 'conversation_create(cap1)';
  const conv = await meko.conversation('court-agent', run, `Remember Together live smoke ${run}`);
  const cid = dig(conv, ['conversation_id', 'id']);
  assert(cid, 'conversation_create returned no conversation_id');
  ok(step);

  step = 'datapack_search';
  const list = await meko.datapacks();
  const packs = Array.isArray(list) ? list : (dig(list, ['datapacks', 'items', 'data']) || []);
  ok(step);
  if (!meko.dp) {
    const found = (Array.isArray(packs) ? packs : []).find(p => dig(p, ['datapack_name', 'name']) === 'remember-together');
    if (found) meko.dp = dig(found, ['datapack_id', 'id']);
    else if (process.env.MEKO_CREATE_DATAPACK === '1') {
      step = 'datapack_create(remember-together)';
      const created = await meko.datapackCreate('remember-together');
      meko.dp = dig(created, ['datapack_id', 'id']);
      assert(meko.dp, 'datapack_create returned no id');
      ok(step);
    } else throw new Error('no MEKO_DATAPACK_ID and no datapack named remember-together; create it in portal or rerun with MEKO_CREATE_DATAPACK=1');
  }
  console.log(`datapack_id=${meko.dp} (not secret; record this)`);

  step = 'rest_datapacks_agree';
  const rest = await meko.restDatapacks();
  assert(JSON.stringify(rest).includes(meko.dp), 'REST GET /datapacks does not contain datapack_id');
  ok(step);

  step = 'conversation_add_message(cap1+6)';
  await meko.turn(cid, `${marker} synthetic fragment`, 'ALLOW (low risk locally)',
    'live smoke: reasoning stored for decision tracing (cap 6)',
    ['ingest', 'minimise', 'verdict'], `${run}-turn-1`);
  ok(step);

  step = 'memory_add_private(cap2)';
  const mem = await meko.memoryAdd(cid, 'court-agent', // agent_id must match conversation (live)
    `SIGNAL ${marker} site=bank type=new_account_inbound device=h_smoke beneficiary=h_smoke amount_band=<1k`);
  const mid = dig(mem, ['memory_id', 'id']);
  assert(mid, 'memory_add returned no memory_id');
  ok(step);

  step = 'memory_promote(cap2-shared)';
  const promoted = await meko.promote([mid]);
  assert(!JSON.stringify(promoted).includes('not_found') || JSON.stringify(promoted).includes(mid),
    'promote reported not_found for the new memory (needs embedding+conversation linkage; wait and retry once)');
  ok(step);

  step = 'knowledgebase_search_finds_promoted(cap2+4)';
  let found = false;
  for (let i = 0; i < 3 && !found; i++) {           // bounded: indexing lag, max 3 searches
    const kb = await meko.kbSearch(marker);
    found = JSON.stringify(kb).includes(marker);
    if (!found) await new Promise(r => setTimeout(r, 3000));
  }
  assert(found, 'promoted memory not found via knowledgebase_search after 3 tries');
  ok(step);

  if (process.env.MEKO_UPLOAD_RULES === '1') {
    step = 'knowledgebase_upload_court_rules(cap4)';
    const rules = readFileSync(new URL('./court-rules.md', import.meta.url), 'utf8');
    const up = await meko.kbUpload('court-rules.md', rules);
    const docId = dig(up, ['document_id', 'id']);
    if (docId) for (let i = 0; i < 10; i++) {
      const st = await meko.kbStatus(docId);
      if (JSON.stringify(st).toLowerCase().includes('completed')) break;
      await new Promise(r => setTimeout(r, 3000));
    }
    const kb = await meko.kbSearch('never disable MFA on request');
    assert(JSON.stringify(kb).toLowerCase().includes('mfa'), 'court-rules not retrievable after upload');
    ok(step);
  }

  step = 'artifact_round_trip(cap5)';
  const evidence = JSON.stringify({ format: 'remember-together.evidence/v1', synthetic_data: true, marker });
  const localHash = createHash('sha256').update(evidence).digest('hex');
  const put = await meko.artifactPut(evidence);
  const hash = dig(put, ['content_hash', 'hash', 'id']);
  assert(hash, 'artifact_put returned no content_hash');
  const back = await meko.artifactGet(hash);
  assert(back === evidence, 'artifact_get bytes differ from put bytes');
  console.log(`artifact_hash=${hash} local_sha256=${localHash} match=${hash === localHash}`);
  ok(step);

  step = 'track_token_usage(cap6)';
  await meko.track(cid, 128); // court-side deterministic count, no LLM
  ok(step);

  step = 'consent_off_contrast(cap2)';
  // Nothing was added for this token; search must not find it. (No
  // memory_add call is the contrast — exactly what court wiring does.)
  const absent = await meko.kbSearch(`${marker}-CONSENT-OFF-NEVER-ADDED`);
  assert(!JSON.stringify(absent).includes('CONSENT-OFF-NEVER-ADDED'),
    'consent-off token unexpectedly present in shared knowledge');
  ok(step);

  console.log(`SMOKE PASS caps 1,2,4,5,6 LIVE run=${run} steps=${done.length} quota=${JSON.stringify(meko.quota)}`);
  console.log('Next: portal screenshots (conversations, collective memory, artifact, Observe trace), then wire court with MEKO_ENABLED=1.');
} catch (e) {
  console.error(`SMOKE FAIL at step "${step}": ${String(e.message || e).slice(0, 300)}`);
  console.error(`passed before failure: ${done.join(', ') || 'none'}  quota=${JSON.stringify(meko.quota)}`);
  console.error('Stop here. Do not loop-retry (free-tier quota is lifetime-capped). Fix the named step, then rerun once.');
  process.exit(1);
}
