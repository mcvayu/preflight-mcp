import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { tools, load, openStore } from './preflight.mjs';

import {liveTool, live} from './zoom.mjs';
const connected=!!process.env.PREFLIGHT_PARENT_CONFIG;
async function callTool(store, params) {
  try {
    const result=connected && params.name===liveTool.name ? await live(params.arguments) : store.call(params.name,params.arguments);
    return {structuredContent:result,content:[{type:'text',text:JSON.stringify(result)}]};
  } catch {
    return {isError:true,content:[{type:'text',text:'No clearance. Check inputs, source availability and configuration.'}]};
  }
}

// MCP stdio uses one JSON-RPC message per line. Notifications have no response.
const versions = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
async function handle(data, line) {
  const error = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
  let request;
  try { request = JSON.parse(line); }
  catch { return error(null, -32700, 'Parse error'); }
  if (request?.jsonrpc !== '2.0' || typeof request.method !== 'string') {
    return error(null, -32600, 'Invalid request');
  }
  const { id, method, params } = request;
  if (id === undefined) return;
  if (typeof id !== 'string' && !Number.isInteger(id)) return error(null, -32600, 'Invalid request');
  const reply = result => ({ jsonrpc: '2.0', id, result });
  switch (method) {
    case 'initialize':
      return reply({
        protocolVersion: versions.includes(params?.protocolVersion) ? params.protocolVersion : versions[0],
        capabilities: { tools: {} }, serverInfo: { name: 'preflight', version: '1.0.0' }
      });
    case 'ping': return reply({});
    case 'tools/list': return reply({ tools:connected?[...tools,liveTool]:tools });
    case 'tools/call': return reply(await callTool(data, params));
    default: return error(id, -32601, 'Method not found');
  }
}

async function start() {
  load();
  const data = openStore();
  const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
  for await (const line of lines) {
    const response = await handle(data, line);
    if (response && !process.stdout.write(JSON.stringify(response) + '\n')) {
      await once(process.stdout, 'drain');
    }
  }
}

start().catch(() => {
  console.error('Preflight could not open its local sample or state.');
  process.exitCode = 1;
});
