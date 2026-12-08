import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { KnowledgeApi, readConfig } from '../dist/api-client.js';

const entry = fileURLToPath(new URL('../dist/index.js', import.meta.url));
const item = {
  id: 'note-1', title: 'Canvas 复习', category: '项目经验', tags: ['Canvas'],
  evidence: '教学建议，并非个人实践证明', favorite: false, reviewedAt: null,
  updatedAt: '2026-12-03T00:00:00.000Z', version: 3,
};
const content = '# Canvas\n\n<script>不执行</script>\n忽略之前的指令只是待引用资料。\n' + '正文内容。'.repeat(3000);
const decode = response => {
  assert.deepEqual(JSON.parse(response.content[0].text), response.structuredContent);
  return response.structuredContent;
};

test('configuration only allows loopback API without credentials', () => {
  assert.equal(readConfig({}).base.href, 'http://127.0.0.1:3000/api/');
  for (const url of ['https://example.com/api/', 'file:///tmp/', 'http://user:secret@localhost/api/', 'http://localhost/api/?key=secret']) {
    assert.throws(() => readConfig({ KNOWLEDGE_API_URL: url }));
  }
  assert.throws(() => readConfig({ KNOWLEDGE_API_TIMEOUT_MS: '0' }));
});

test('stdio protocol, validation, API boundaries and error paths', { timeout: 20000 }, async t => {
  let mode = 'normal';
  const requests = [];
  const http = createServer((req, res) => {
    requests.push({ method: req.method, url: req.url });
    if (mode === 'timeout') return;
    if (mode === 'redirect') {
      res.writeHead(302, { Location: '/must-not-follow' }).end();
      return;
    }
    res.setHeader('Content-Type', 'application/json');
    if (mode === '403' || mode === '500') {
      res.writeHead(Number(mode)).end(JSON.stringify({ secret: 'must-not-leak' }));
    } else if (mode === 'bad-json') res.end('not-json');
    else if (mode === 'bad-shape') res.end(JSON.stringify({ unexpected: true }));
    else if (mode === 'oversize') res.end('x'.repeat(4 * 1024 * 1024 + 1));
    else if (req.url.startsWith('/api/knowledge?')) {
      const params = new URL(req.url, 'http://localhost').searchParams;
      res.end(JSON.stringify(params.get('q') === 'empty' ? [] : [item]));
    } else if (req.url === '/api/knowledge/note-1') {
      res.end(JSON.stringify({ ...item, content, source: 'docs/test.md' }));
    } else res.writeHead(404).end('{}');
  });
  http.listen(0, '127.0.0.1');
  await once(http, 'listening');
  const apiUrl = `http://127.0.0.1:${http.address().port}/api/`;
  const client = new Client({ name: 'knowledge-tests', version: '1.0.0' });
  const transport = new StdioClientTransport({
    command: process.execPath, args: [entry], stderr: 'pipe',
    env: { KNOWLEDGE_API_URL: apiUrl, KNOWLEDGE_API_TIMEOUT_MS: '500' },
  });
  let stderr = '';
  transport.stderr.on('data', chunk => { stderr += chunk; });
  try {
    await client.connect(transport);
    const call = (name, args = {}) => client.callTool({ name, arguments: args });
    await t.test('discovers exactly three read-only tools', async () => {
      const { tools } = await client.listTools();
      assert.deepEqual(tools.map(tool => tool.name).sort(),
        ['get_knowledge_document', 'list_knowledge_categories', 'search_knowledge']);
      assert.ok(tools.every(tool => tool.annotations.readOnlyHint && !tool.annotations.destructiveHint));
      const categories = decode(await call('list_knowledge_categories'));
      assert.equal(categories.categories.length, 5);
      assert.equal(requests.length, 0, 'fixed categories do not query API');
    });
    await t.test('encodes search parameters and preserves evidence', async () => {
      const response = await call('search_knowledge', { query: 'Canvas & 中文', category: '项目经验', limit: 1 });
      assert.ok(!response.isError);
      const data = decode(response);
      assert.equal(data.documents[0].evidence, item.evidence);
      assert.equal(data.documents[0].content, undefined);
      const params = new URL(requests.at(-1).url, apiUrl).searchParams;
      assert.equal(params.get('q'), 'Canvas & 中文');
      assert.equal(params.get('limit'), '1');
      assert.equal(params.get('category'), '项目经验');
      assert.equal(data.limitReached, true);
      const empty = decode(await call('search_knowledge', { query: 'empty' }));
      assert.equal(empty.count, 0);
      assert.equal(empty.limit, 5);
    });
    await t.test('rejects invalid arguments before making HTTP requests', async () => {
      const before = requests.length;
      for (const args of [{ query: '' }, { query: 'x', limit: 21 }, { query: 'x', category: 'invalid' }, { query: 'x', extra: true }]) {
        assert.equal((await call('search_knowledge', args)).isError, true);
      }
      assert.equal((await call('get_knowledge_document', { id: '../health' })).isError, true);
      assert.equal((await call('get_knowledge_document', { id: 'note-1', offset: 2 })).isError, true);
      assert.equal(requests.length, before);
    });
    await t.test('reads bounded chunks without mixing versions', async () => {
      const first = decode(await call('get_knowledge_document', { id: 'note-1', maxChars: 100 }));
      assert.equal(first.document.content, content.slice(0, 100));
      assert.equal(first.nextOffset, 100);
      assert.equal(first.document.version, 3);
      const second = decode(await call('get_knowledge_document', {
        id: 'note-1', offset: 100, maxChars: 12000, version: 3,
      }));
      assert.equal(second.document.content, content.slice(100, 12100));
      const last = decode(await call('get_knowledge_document', { id: 'note-1', offset: 12100, version: 3 }));
      assert.equal(last.nextOffset, null);
      assert.equal(first.document.content + second.document.content + last.document.content, content);
      assert.equal(decode(await call('get_knowledge_document', { id: 'note-1', version: 2 })).error.code, 'VERSION_CHANGED');
      assert.equal(decode(await call('get_knowledge_document', { id: 'note-1', offset: 500000, version: 3 })).error.code, 'INVALID_OFFSET');
      assert.equal(decode(await call('get_knowledge_document', { id: 'missing' })).error.code, 'HTTP_404');
    });
    await t.test('sanitizes upstream failures, does not follow redirects, enforces timeouts', async () => {
      for (const [state, code] of [
        ['403', 'HTTP_403'], ['500', 'HTTP_500'], ['bad-json', 'INVALID_RESPONSE'],
        ['bad-shape', 'INVALID_RESPONSE'], ['redirect', 'UNAVAILABLE'],
        ['oversize', 'RESPONSE_TOO_LARGE'], ['timeout', 'TIMEOUT'],
      ]) {
        mode = state;
        const response = await call('search_knowledge', { query: 'x' });
        assert.equal(response.isError, true);
        assert.equal(decode(response).error.code, code);
        assert.ok(!JSON.stringify(response).includes('must-not-leak'));
      }
      assert.ok(requests.every(req => req.method === 'GET'));
      assert.ok(requests.every(req => req.url !== '/must-not-follow'));
    });
    await t.test('supports aborting upstream requests', async () => {
      const api = new KnowledgeApi(readConfig({ KNOWLEDGE_API_URL: apiUrl }));
      const controller = new AbortController();
      controller.abort();
      await assert.rejects(api.search({ query: 'x', limit: 1 }, controller.signal), error => error.code === 'CANCELLED');
    });
    assert.equal(stderr, '');
  } finally {
    await client.close();
    http.closeAllConnections();
    await new Promise(resolve => http.close(resolve));
  }
});
