#!/usr/bin/env node
// Thin stdio wrapper: forwards JSON-RPC to the hosted remote MCP endpoint.
const readline = require('node:readline');
const ENDPOINT = process.env.SHOPIFY_INTEL_MCP_URL || 'https://newkwlab.com/shopify-intel/mcp';
const API_KEY = process.env.SHOPIFY_INTEL_API_KEY || process.env.NEWKWLAB_API_KEY || '';
let sessionId = '';
async function forward(msg) {
  const headers = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' };
  if (API_KEY) headers.authorization = 'Bearer ' + API_KEY;
  if (sessionId) headers['mcp-session-id'] = sessionId;
  const res = await fetch(ENDPOINT, { method: 'POST', headers, body: JSON.stringify(msg) });
  const sid = res.headers.get('mcp-session-id');
  if (sid) sessionId = sid;
  const text = await res.text();
  if (!text.trim()) return null;
  try { return JSON.parse(text); } catch {}
  let last = null;
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith('data:')) { try { last = JSON.parse(line.slice(5).trim()); } catch {} }
  }
  if (last) return last;
  throw new Error('Remote MCP returned HTTP ' + res.status + ': ' + text.slice(0, 300));
}
const rl = readline.createInterface({ input: process.stdin });
let chain = Promise.resolve();
rl.on('line', (line) => {
  if (!line.trim()) return;
  chain = chain.then(async () => {
    let msg;
    try { msg = JSON.parse(line); } catch { return; }
    try {
      const out = await forward(msg);
      if (out && msg.id !== undefined) process.stdout.write(JSON.stringify(out) + '\n');
    } catch (e) {
      if (msg.id !== undefined) process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, error: { code: -32603, message: String(e && e.message || e) } }) + '\n');
    }
  });
});
