/**
 * Smoke test: boot the MCP server over stdio and list its tools.
 * Does not require the backend to be running — it only exercises MCP wiring.
 *
 *   node scripts/probe.mjs
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const serverPath = join(here, '..', 'src', 'index.mjs');

const transport = new StdioClientTransport({
  command: process.execPath,
  args: [serverPath],
  env: {
    ...process.env,
    TEAMPULSE_API_URL: process.env.TEAMPULSE_API_URL ?? 'http://localhost:5001/api',
    TEAMPULSE_EMAIL: process.env.TEAMPULSE_EMAIL ?? 'kiro@teampulse.local',
    TEAMPULSE_PASSWORD: process.env.TEAMPULSE_PASSWORD ?? 'placeholder',
  },
});

const client = new Client({ name: 'probe', version: '1.0.0' });
await client.connect(transport);
const { tools } = await client.listTools();
console.log(`Discovered ${tools.length} tools:`);
for (const t of tools) {
  console.log(`  - ${t.name}: ${t.description?.slice(0, 70) ?? ''}...`);
}
await client.close();
process.exit(0);
