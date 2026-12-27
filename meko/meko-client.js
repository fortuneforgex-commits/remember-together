// Meko MCP adapter — Remember Together (ContextCon). Synthetic data only.
// Key NEVER in code/chat/files/logs: env MEKO_API_KEY (local smoke, injected
// from secure storage at runtime) / Worker secret binding (hosted court).
// Caps: 1 conversations, 2 memory private->promote, 4 knowledge,
//       5 artifacts, 6 decision tracing. LIVE-VERIFIED 27 Dec 2026:
//       smoke-bfeaa73f PASS caps 1,2,4,5,6 (5/8) against the real
//       endpoint, datapack remember-together. Caps 3,7,8 NOT claimed.
//       Live API notes: conversation_id required on most tools;
//       agent_id must match the conversation's agent; memory_add field
//       is `text`; datapack name field is `datapack_name`; artifacts go
//       via MCP artifact_put with base64 content.
const MCP = 'https://mcp.mekodata.ai/mcp', REST = 'https://api.mekodata.ai/api/v1';

// Tool results arrive as MCP content blocks; the payload is usually JSON in a
// text block. Parse defensively: return the parsed object when possible,
// otherwise the raw text / structured content, so callers can dig for ids
// without assuming one exact schema (docs lag the live API).
export function unwrapToolResult(result) {
  if (!result || typeof result !== 'object') return result;
  if (result.structuredContent) return result.structuredContent;
  const texts = (result.content || []).filter(c => c && c.type === 'text').map(c => c.text);
  if (texts.length === 1) { try { return JSON.parse(texts[0]); } catch { return texts[0]; } }
  if (texts.length > 1) return texts.map(t => { try { return JSON.parse(t); } catch { return t; } });
  return result;
}
// Find the first value for any of `keys` anywhere in a nested payload.
export function dig(obj, keys, depth = 0) {
  if (!obj || typeof obj !== 'object' || depth > 6) return undefined;
  for (const k of keys) if (obj[k] !== undefined && obj[k] !== null && obj[k] !== '') return obj[k];
  for (const v of Object.values(obj)) { const hit = dig(v, keys, depth + 1); if (hit !== undefined) return hit; }
  return undefined;
}

export class Meko {
  constructor({ apiKey, datapackId, fetchFn = fetch, timeoutMs = 30000 } = {}) {
    if (!apiKey) throw new Error('MEKO_API_KEY missing (secure handoff only; see README)');
    this.k = apiKey; this.dp = datapackId || null; this.f = fetchFn;
    this.timeoutMs = timeoutMs; this.id = 0; this.sid = null;
    this.quota = { turns: 0, searches: 0, memoryAdds: 0, other: 0 }; // local estimate, logged by smoke
    this.agentByCid = {}; this.lastCid = null; // live API: agent_id must match conversation
  }
  h(extra = {}) {
    return { Authorization: `Bearer ${this.k}`, 'User-Agent': 'remember-together-court/0.2',
      'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...extra };
  }
  async _fetch(url, opts) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), this.timeoutMs);
    try { return await this.f(url, { ...opts, signal: ctl.signal }); }
    finally { clearTimeout(timer); }
  }
  async rpc(method, params) {
    const r = await this._fetch(MCP, { method: 'POST',
      headers: this.h(this.sid ? { 'Mcp-Session-Id': this.sid } : {}),
      body: JSON.stringify({ jsonrpc: '2.0', id: ++this.id, method, params }) });
    this.sid = r.headers.get('mcp-session-id') || this.sid;
    const t = await r.text();
    if (!r.ok) throw new Error(`mcp http ${r.status} on ${method}`); // body may echo request; never log it
    const line = t.startsWith('event:') || t.includes('\ndata:')
      ? t.split('\n').filter(l => l.startsWith('data:')).pop()?.slice(5).trim() : t;
    let j; try { j = JSON.parse(line); } catch { throw new Error(`mcp non-JSON response on ${method}`); }
    if (j.error) throw new Error(j.error.message || `mcp error on ${method}`);
    return j.result;
  }
  async init() {
    await this.rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {},
      clientInfo: { name: 'remember-together', version: '0.2' } });
    await this._fetch(MCP, { method: 'POST',
      headers: this.h(this.sid ? { 'Mcp-Session-Id': this.sid } : {}),
      body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) }).catch(() => {});
  }
  async tool(name, args = {}) {
    const withDp = this.dp && args.datapack_id === undefined ? { datapack_id: this.dp, ...args } : args;
    const result = await this.rpc('tools/call', { name, arguments: withDp });
    if (result && result.isError) {
      const msg = unwrapToolResult(result);
      throw new Error(`tool ${name} failed: ${typeof msg === 'string' ? msg.slice(0, 200) : 'isError'}`);
    }
    if (name === 'conversation_add_message') this.quota.turns++;
    else if (name.endsWith('_search')) this.quota.searches++;
    else if (name === 'memory_add') this.quota.memoryAdds++;
    else this.quota.other++;
    return unwrapToolResult(result);
  }
  // Datapacks. Live API: datapack_search/create require conversation_id;
  // the datapack's name field is `datapack_name`.
  datapacks(cid = this.lastCid) { return this.tool('datapack_search', { conversation_id: cid, query: 'remember-together' }); }
  datapackCreate(name, cid = this.lastCid) { // lifetime-capped: call deliberately
    return this.tool('datapack_create', { name, datapack_name: name, conversation_id: cid });
  }
  async restDatapacks() {
    const r = await this._fetch(`${REST}/datapacks?limit=10`, { headers: this.h() });
    if (!r.ok) throw new Error('rest datapacks ' + r.status);
    return r.json();
  }
  // 1 Conversations (+6 reasoning/plan tracing)
  async conversation(agent, run, title) {
    const r = await this.tool('conversation_create', { agent_id: agent, session_id: `${run}-${agent}`, title });
    const cid = dig(r, ['conversation_id', 'id']);
    if (cid) { this.agentByCid[cid] = agent; this.lastCid = cid; }
    return r;
  }
  turn(cid, input, output, reasoning, plan, seed) {
    // Live API: agent_id required and must match the conversation's agent.
    return this.tool('conversation_add_message',
      { conversation_id: cid, agent_id: this.agentByCid[cid] || 'court-agent', input, output, reasoning, plan, seed });
  }
  // 2 Memory private -> promote (shared/collective)
  memoryAdd(cid, agent, text) {
    // Live API: field is `text` (not `memory`); agent must match conversation.
    return this.tool('memory_add', { conversation_id: cid, agent_id: this.agentByCid[cid] || agent, text });
  }
  memorySearch(q, cid = this.lastCid) { return this.tool('memory_search', { query: q, conversation_id: cid }); }
  promote(ids, cid = this.lastCid) { return this.tool('memory_promote', { memory_ids: ids, conversation_id: cid }); }
  // 4 Knowledge (conversation_id required live)
  kbSearch(q, cid = this.lastCid) { return this.tool('knowledgebase_search', { query: q, conversation_id: cid }); }
  kbUpload(name, content, cid = this.lastCid) { return this.tool('knowledgebase_upload_document', { filename: name, content, conversation_id: cid }); }
  kbStatus(id, cid = this.lastCid) { return this.tool('knowledgebase_document_status', { document_id: id, conversation_id: cid }); }
  // 5 Artifacts (live: MCP artifact_put/artifact_get, base64 content,
  // content-addressed by SHA-256; hash matched local SHA-256 in smoke)
  artifactPut(bytes, filename = 'evidence.json', cid = this.lastCid) {
    const buf = typeof bytes === 'string' ? Buffer.from(bytes) : Buffer.from(bytes);
    return this.tool('artifact_put', { filename, content_base64: buf.toString('base64'),
      content_type: 'application/json', conversation_id: cid });
  }
  async artifactGet(hash, cid = this.lastCid) {
    const r = await this.tool('artifact_get', { content_hash: hash, conversation_id: cid });
    const b64 = dig(r, ['content_base64', 'content', 'data']);
    if (typeof b64 === 'string') { try { return Buffer.from(b64, 'base64').toString('utf8'); } catch { return b64; } }
    return typeof r === 'string' ? r : JSON.stringify(r);
  }
  // 6 Tracing token counts (court-side deterministic counts, no LLM spend)
  track(cid, tokens, name = 'court-decision') { return this.tool('track_token_usage', { conversation_id: cid, name, total_tokens: tokens }); }
}
export const fromEnv = (env = process.env) =>
  new Meko({ apiKey: env.MEKO_API_KEY, datapackId: env.MEKO_DATAPACK_ID });
