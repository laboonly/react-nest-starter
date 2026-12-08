import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createServer } from './server.js';

async function main() {
  const server = createServer();
  const transport = new StdioServerTransport();
  let closing = false;
  const close = async () => {
    if (closing) return;
    closing = true;
    await server.close();
  };
  process.once('SIGINT', () => { void close(); });
  process.once('SIGTERM', () => { void close(); });
  process.stdin.once('end', () => { void close(); });
  await server.connect(transport);
}

// stdout is reserved for MCP protocol messages.
main().catch(() => {
  console.error('MCP startup failed. Check Node version and KNOWLEDGE_API_URL / KNOWLEDGE_API_TIMEOUT_MS.');
  process.exitCode = 1;
});
