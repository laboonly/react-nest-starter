import 'dotenv/config';
import * as assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { loadCorpus } from '../src/knowledge/chat-corpus';

const prisma = new PrismaClient();
const base = 'http://127.0.0.1:3000/api/knowledge';
const ids: string[] = [];
async function call(path: string, method = 'GET', body?: unknown) {
  return fetch(base + path, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
}
const text = (text: string) => ({ type: 'text', text });
const paragraph = (value: string) => ({ type: 'paragraph', content: [text(value)] });
async function main() {
  const editorContent = { type: 'doc', content: [
    { type: 'heading', attrs: { level: 2 }, content: [text('编辑器验证')] },
    paragraph('混合检索验证词 editor verification'),
    { type: 'paragraph', content: [{ ...text('强调'), marks: [{ type: 'bold' }, { type: 'italic' }] }] },
    { type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: true }, content: [paragraph('完成验证')] }] },
    { type: 'codeBlock', attrs: { language: 'typescript' }, content: [text('const value = "<div>";')] },
    { type: 'table', content: [{ type: 'tableRow', content: [
      { type: 'tableHeader', content: [paragraph('字段')] }, { type: 'tableHeader', content: [paragraph('值')] },
    ] }, { type: 'tableRow', content: [
      { type: 'tableCell', content: [paragraph('状态')] }, { type: 'tableCell', content: [paragraph('正常')] },
    ] }] },
  ] };
  const input = { title: `__editor_test__${randomUUID()}`, category: '实战记录', tags: ['测试'], evidence: '专用临时测试数据', editorContent, clientRequestId: randomUUID() };
  const response = await call('', 'POST', input);
  const doc = await response.json() as any;
  assert.equal(response.status, 201, JSON.stringify(doc)); ids.push(doc.id);
  assert.match(doc.content, /编辑器验证/); assert.match(doc.content, /const value/); assert.match(doc.content, /状态/);
  const row = await prisma.knowledgeDocument.findUniqueOrThrow({ where: { id: doc.id } });
  assert.ok(row.editorContent); assert.equal(row.content, doc.content);
  assert.equal((await loadCorpus(prisma)).find(item => item.id === doc.id)?.content, doc.content);
  execFileSync(process.execPath, [resolve(__dirname, '../../mcp/scripts/verify.mjs')], {
    env: { ...process.env, MCP_VERIFY_QUERY: input.title, MCP_VERIFY_DOCUMENT_ID: doc.id }, stdio: 'pipe',
  });
  assert.equal((await (await call('', 'POST', input)).json() as any).id, doc.id, 'creation must be idempotent');
  assert.ok((await (await call(`?q=editor%20verification`)).json() as any[]).some(d => d.id === doc.id));
  const bad = [
    { type: 'doc', content: [{ type: 'script' }] },
    { type: 'doc', content: [{ type: 'paragraph', content: [{ ...text('bad'), marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] }] }] },
    { type: 'doc', content: [{ type: 'heading', attrs: { level: 9 }, content: [text('bad')] }] },
    { type: 'doc', content: [{ type: 'paragraph', attrs: { onclick: 'x' } }] },
  ];
  for (const value of bad) assert.equal((await call(`/${doc.id}`, 'PATCH', { version: 1, editorContent: value })).status, 400);
  const results = await Promise.all([call(`/${doc.id}`, 'PATCH', { version: 1, favorite: true }), call(`/${doc.id}`, 'PATCH', { version: 1, reviewed: true })]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  assert.ok((await (await call(`/${doc.id}`)).json() as any).editorContent, 'metadata must preserve JSON');
  const legacy = await (await call(`/${doc.id}`, 'PATCH', { version: 2, content: '# Markdown 更新' })).json() as any;
  assert.equal(legacy.editorContent, null); assert.equal(legacy.content, '# Markdown 更新');
  console.log('PASS: JSON/Markdown persistence, validation, idempotency, search, optimistic conflict and legacy writes');
}
main().finally(async () => {
  await prisma.knowledgeDocument.deleteMany({ where: { id: { in: ids } } });
  await prisma.$disconnect();
}).catch(error => { console.error(error); process.exitCode = 1; });
