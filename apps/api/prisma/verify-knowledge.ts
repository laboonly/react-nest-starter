import 'dotenv/config';
import * as assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { KnowledgeLocalGuard } from '../src/knowledge/knowledge.controller';
import type { ExecutionContext } from '@nestjs/common';

const prisma = new PrismaClient();
const base = process.env.KNOWLEDGE_TEST_URL ?? 'http://127.0.0.1:3000/api/knowledge';
let id: string | undefined;

async function call(path: string, method = 'GET', body?: unknown) {
  return fetch(`${base}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

async function main() {
  const title = `知识库集成验证-${randomUUID()}`;
  const created = await call('', 'POST', {
    title, content: '# 持久化验证\n\n唯一检索词：测试事务版本。',
    category: '实战记录', tags: ['测试'], evidence: '自动化临时测试数据',
  });
  const document = await created.json();
  id = document.id;
  assert.equal(created.status, 201);
  assert.equal(document.version, 1);
  assert.equal((await prisma.knowledgeDocument.findUniqueOrThrow({ where: { id } })).title, title);

  const list = await (await call(`?q=${encodeURIComponent(title)}&category=${encodeURIComponent('实战记录')}`)).json();
  assert.equal(list.length, 1);
  assert.equal(list[0].id, id);
  assert.equal(list[0].content, undefined, '列表不应传输全文');
  const results = await Promise.all([
    call(`/${id}`, 'PATCH', { version: 1, content: '并发修改 A' }),
    call(`/${id}`, 'PATCH', { version: 1, content: '并发修改 B' }),
  ]);
  assert.deepEqual(results.map(result => result.status).sort(), [200, 409]);
  const latest = await (await call(`/${id}`)).json();
  assert.equal(latest.version, 2);
  assert.ok(['并发修改 A', '并发修改 B'].includes(latest.content));
  const marked = await (await call(`/${id}`, 'PATCH', { version: 2, favorite: true, reviewed: true })).json();
  assert.equal(marked.favorite, true);
  assert.ok(marked.reviewedAt);
  assert.equal((await (await call(`?q=${encodeURIComponent(title)}&favorite=true`)).json()).length, 1);
  assert.equal((await call(`/${id}`, 'PATCH', { version: 1, title: '不可覆盖' })).status, 409);
  assert.equal((await call(`/${id}`, 'PATCH', { version: 3, title: '' })).status, 400);
  assert.equal((await call(`/${id}`, 'PATCH', { version: 3, sourceKey: 'override' })).status, 400);
  assert.equal((await call('/missing-test-document')).status, 404);
  assert.equal((await call('/missing-test-document', 'PATCH', { version: 1, title: 'x' })).status, 404);
  assert.equal((await call('?favorite=invalid')).status, 400);
  assert.equal((await call('?limit=0')).status, 400);
  assert.equal((await call('?limit=21')).status, 400);
  assert.ok((await (await call('?limit=1')).json()).length <= 1);

  const previous = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = 'production';
    assert.throws(() => new KnowledgeLocalGuard().canActivate({} as ExecutionContext));
  } finally {
    if (previous === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
  }
  console.log('通过：数据库写入、正文读取、搜索筛选、收藏回顾、并发冲突、输入校验、404 和生产环境保护。');
}

main().catch(error => { console.error(error); process.exitCode = 1; })
  .finally(async () => {
    if (id) await prisma.knowledgeDocument.delete({ where: { id } });
    await prisma.$disconnect();
  });
