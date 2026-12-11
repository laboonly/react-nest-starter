import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const client = new Client({ name: 'knowledge-live-verifier', version: '1.0.0' });
const transport = new StdioClientTransport({
  command: process.execPath,
  args: [fileURLToPath(new URL('../dist/index.js', import.meta.url))],
  env: {
    KNOWLEDGE_API_URL: process.env.KNOWLEDGE_API_URL ?? 'http://127.0.0.1:3000/api/',
    KNOWLEDGE_API_TIMEOUT_MS: '10000',
  },
  stderr: 'inherit',
});
async function call(name, args = {}) {
  const response = await client.callTool({ name, arguments: args });
  assert.ok(!response.isError, JSON.stringify(response));
  return response.structuredContent;
}
try {
  await client.connect(transport);
  assert.equal((await client.listTools()).tools.length, 3);
  const categories = await call('list_knowledge_categories');
  assert.equal(categories.categories.length, 5);
  const search = await call('search_knowledge', { query: process.env.MCP_VERIFY_QUERY ?? 'CodeMirror', limit: 2 });
  assert.ok(search.documents.length > 0, '请先运行 pnpm knowledge:import 导入资料');
  assert.ok(search.documents.length <= 2);
  const found = search.documents[0];
  if (process.env.MCP_VERIFY_DOCUMENT_ID) assert.equal(found.id, process.env.MCP_VERIFY_DOCUMENT_ID);
  let page = await call('get_knowledge_document', { id: found.id, maxChars: 100 });
  assert.equal(page.document.id, found.id);
  assert.equal(page.document.version, found.version);
  assert.ok(page.document.content);
  if (page.nextOffset !== null) {
    page = await call('get_knowledge_document', {
      id: found.id, offset: page.nextOffset, version: page.document.version, maxChars: 100,
    });
    assert.equal(page.offset, 100);
  }
  const missing = await client.callTool({ name: 'get_knowledge_document', arguments: { id: 'missing-mcp-check' } });
  assert.equal(missing.isError, true);
  assert.equal(missing.structuredContent.error.code, 'HTTP_404');
  console.log('通过：stdio 初始化、三个工具发现、真实知识库搜索、分段读取、版本与来源返回、404。未写入任何资料。');
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await client.close();
}
