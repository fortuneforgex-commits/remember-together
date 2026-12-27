// Offline mock test — synthetic, no key, no quota burn. Run: node meko.test.mjs
import{Meko}from'./meko-client.js';import assert from'node:assert';
const calls=[];const fake=async(url,o)=>{calls.push([url,o]);const b=o.body?JSON.parse(o.body):{};
 const reply=b.method==='tools/call'?{result:b.params.name==='conversation_create'?{conversation_id:'c1'}:{ok:b.params.name}}:{result:{}};
 return{ok:true,headers:{get:()=>'sess1'},text:async()=>JSON.stringify({jsonrpc:'2.0',id:b.id,...reply}),json:async()=>({content_hash:'abc'})}};
const m=new Meko({apiKey:'test-only-not-real',datapackId:'dp1',fetchFn:fake});
await m.init();
await m.conversation('bank-agent','run1','Northbank fragment intake');       // cap1
await m.turn('c1','frag','ALLOW','local risk 10',['ingest','score'],'run1-bank'); // cap1+6
await m.memoryAdd('c1','bank-agent','SIGNAL run1 hashed-device band=mid');   // cap2 private
await m.promote(['m1','m2','m3']);                                           // cap2 shared
await m.kbSearch('ring threshold');                                          // cap4
const a=await m.artifactPut('{"evidence":"synthetic"}');assert.equal(a.ok,'artifact_put'); // cap5 MCP base64
await m.track('c1',128);                                                     // cap6
const tools=calls.filter(c=>c[1].body?.includes('tools/call')).map(c=>JSON.parse(c[1].body).params.name);
assert.deepEqual(tools,['conversation_create','conversation_add_message','memory_add','memory_promote','knowledgebase_search','artifact_put','track_token_usage']);
// Live API shapes (verified smoke-bfeaa73f, 27 Dec 2026)
const argsOf=n=>JSON.parse(calls.find(c=>c[1].body?.includes(`"name":"${n}"`))[1].body).params.arguments;
assert.equal(argsOf('conversation_add_message').agent_id,'bank-agent'); // must match conversation agent
assert.equal(argsOf('memory_add').text,'SIGNAL run1 hashed-device band=mid'); // field is text, not memory
assert.equal(argsOf('memory_add').agent_id,'bank-agent');
assert.equal(argsOf('memory_promote').conversation_id,'c1');
assert.equal(argsOf('knowledgebase_search').conversation_id,'c1');
assert.equal(Buffer.from(argsOf('artifact_put').content_base64,'base64').toString(),'{\"evidence\":\"synthetic\"}');
assert.equal(argsOf('artifact_put').conversation_id,'c1');
assert.equal(argsOf('track_token_usage').name,'court-decision');
assert.ok(calls.every(c=>c[1].headers.Authorization.startsWith('Bearer ')&&c[1].headers['User-Agent']));
console.log('MEKO MOCK PASS caps 1,2,4,5,6 live-shapes tools:',tools.join(','));

// --- extended: SSE framing, isError, HTTP failure, unwrap/dig, quota count ---
import { unwrapToolResult, dig } from './meko-client.js';
assert.deepEqual(unwrapToolResult({ content: [{ type: 'text', text: '{"a":1}' }] }), { a: 1 });
assert.equal(dig({ x: [{ conversation_id: 'c9' }] }, ['conversation_id', 'id']), 'c9');
const sse = async (url, o) => { const b = JSON.parse(o.body || '{}');
  const payload = JSON.stringify({ jsonrpc: '2.0', id: b.id, result: { content: [{ type: 'text', text: '{"memory_id":"m9"}' }] } });
  return { ok: true, headers: { get: () => 'sess2' }, text: async () => `event: message\ndata: ${payload}\n\n`, json: async () => ({}) }; };
const m2 = new Meko({ apiKey: 'test-only-not-real', datapackId: 'dp1', fetchFn: sse });
assert.equal(dig(await m2.memoryAdd('c1', 'bank-agent', 'SIGNAL x'), ['memory_id']), 'm9');
assert.equal(m2.quota.memoryAdds, 1);
const errFake = async () => ({ ok: true, headers: { get: () => null },
  text: async () => JSON.stringify({ jsonrpc: '2.0', id: 1, result: { isError: true, content: [{ type: 'text', text: 'quota exceeded' }] } }), json: async () => ({}) });
await assert.rejects(() => new Meko({ apiKey: 'x', datapackId: 'dp', fetchFn: errFake }).kbSearch('q'), /quota exceeded/);
const httpFake = async () => ({ ok: false, status: 401, headers: { get: () => null }, text: async () => 'nope', json: async () => ({}) });
await assert.rejects(() => new Meko({ apiKey: 'x', datapackId: 'dp', fetchFn: httpFake }).datapacks(), /http 401/);
assert.throws(() => new Meko({}), /MEKO_API_KEY missing/);
console.log('MEKO CLIENT EXTENDED MOCK PASS sse/isError/http/unwrap/dig/quota');
