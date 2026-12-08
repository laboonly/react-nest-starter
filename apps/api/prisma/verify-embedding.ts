import 'dotenv/config';
import * as assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { contentHash, cosine, embeddingConfig, requestEmbeddings, splitDocument } from '../src/knowledge/embedding-core';
import { EmbeddingStore } from '../src/knowledge/embedding-store';

const prisma = new PrismaClient();
const ids: string[] = [];
let profile: string | undefined;
let requests = 0;
let mode: 'valid' | 'duplicate' | 'zero' | 'http-error' = 'valid';
const server = createServer(async (request, response) => {
  let body = '';
  for await (const part of request) body += part;
  const input = JSON.parse(body).input as string[];
  requests++;
  if (mode === 'http-error') { response.writeHead(503).end(); return; }
  response.setHeader('Content-Type', 'application/json');
  response.end(JSON.stringify({
    data: input.map((text, index) => ({
      index: mode === 'duplicate' ? 0 : index,
      embedding: mode === 'zero' ? [0, 0] : /目标|同义/.test(text) ? [1, 0] : [0, 1],
    })).reverse(),
    usage: { prompt_tokens: input.length * 10 },
  }));
});

async function main() {
  const content = `前言\n# 标题\n${'中文😀'.repeat(1000)}\n\n## 子标题\n\`\`\`md\n# 代码中的标题\n\`\`\`\n正文`;
  const chunks = splitDocument(content);
  assert.ok(chunks.length > 3);
  assert.equal(chunks[0].start, 0);
  assert.equal(chunks.at(-1)!.end, content.length);
  for (const [i, chunk] of chunks.entries()) {
    assert.equal(chunk.text, content.slice(chunk.start, chunk.end));
    assert.ok(chunk.text.length <= 1200);
    assert.ok(!/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/.test(chunk.text));
    if (i) assert.ok(chunk.start <= chunks[i - 1].end, '不能遗漏正文');
  }
  assert.ok(!chunks.some(chunk => chunk.heading.includes('代码中的标题')));
  assert.equal(cosine([1, 0], [1, 0]), 1);
  assert.equal(cosine([1, 0], [0, 1]), 0);
  assert.throws(() => cosine([1], [1, 0]));
  assert.notEqual(contentHash({ title: 'a', content: 'b' }), contentHash({ title: 'a', content: 'c' }));

  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  process.env.EMBEDDING_BASE_URL = `http://127.0.0.1:${address.port}/v1`;
  process.env.EMBEDDING_MODEL = `fixture-${randomUUID()}`;
  delete process.env.EMBEDDING_API_KEY;
  delete process.env.EMBEDDING_PRICE_PER_MILLION;
  delete process.env.EMBEDDING_CURRENCY;
  const config = embeddingConfig();
  profile = config.profile;
  assert.deepEqual((await requestEmbeddings(config, ['目标', '其他'])).vectors, [[1, 0], [0, 1]]);
  mode = 'duplicate';
  await assert.rejects(() => requestEmbeddings(config, ['a', 'b']));
  mode = 'zero';
  await assert.rejects(() => requestEmbeddings(config, ['a']));
  mode = 'valid';

  for (const text of ['目标正文', '其他正文']) {
    const document = await prisma.knowledgeDocument.create({
      data: { title: `Embedding临时验证-${randomUUID()}`, content: `# 片段\n${text}`,
        category: '实战记录', tags: [], evidence: '自动化临时数据，模拟向量不用于真实检索' },
    });
    ids.push(document.id);
  }
  // Scope every corpus read to fixtures; real user documents never reach the fake model.
  const scoped = prisma.$extends({
    query: { knowledgeDocument: {
      findMany({ args, query }) {
        args.where = { AND: [args.where ?? {}, { id: { in: ids } }] };
        return query(args);
      },
    } },
  });
  const store = new EmbeddingStore(scoped as unknown as PrismaClient);
  const first = await store.prepare();
  assert.equal(first.length, 2);
  assert.deepEqual(await store.prepare(), first);
  await assert.rejects(() => store.compare('同义'), /索引不完整/);
  await store.index();
  const calls = requests;
  await store.index();
  assert.equal(requests, calls, '已完成索引不应重复调用模型');
  const result = await store.compare('同义', [ids[0]], 1);
  assert.equal(result.keyword.metrics!.hitAtK, false);
  assert.equal(result.vector.metrics!.hitAtK, true);
  assert.equal(result.vector.results[0].id, ids[0]);
  assert.equal(result.vector.inputTokens, 10);
  assert.equal(result.vector.estimatedCost, null);

  await prisma.knowledgeDocument.update({ where: { id: ids[0] }, data: { favorite: true, version: { increment: 1 } } });
  assert.deepEqual(await store.prepare(), first);
  await prisma.knowledgeDocument.update({ where: { id: ids[0] }, data: { content: '# 新版本\n目标更新正文' } });
  await assert.rejects(() => store.compare('同义'), /索引不完整/);
  mode = 'http-error';
  await assert.rejects(() => store.index(), /调用失败/);
  assert.equal((await prisma.knowledgeEmbeddingIndex.count({ where: { profile, status: 'failed' } })), 1);
  mode = 'valid';
  await store.index();
  process.env.EMBEDDING_PRICE_PER_MILLION = '2';
  process.env.EMBEDDING_CURRENCY = 'CNY';
  const priced = await store.compare('同义', [ids[0]]);
  assert.equal(priced.vector.estimatedCost, 0.00002);
  assert.equal(priced.vector.results[0].text, '# 新版本\n目标更新正文');
  const runs = await prisma.knowledgeRetrievalRun.findMany({ where: { profile } });
  assert.ok(runs.some(run => run.kind === 'comparison'));
  assert.ok(runs.some(run => run.status === 'failed' && run.inputTokens === null && run.estimatedCost === null));
  console.log('通过：原文分块/偏移、Unicode、向量响应校验、数据库幂等、跳过旧索引、失败重试、关键词/向量对比、命中指标与用量费用。模拟服务仅处理临时测试文档。');
}

main().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
  server.close();
  if (profile) await prisma.knowledgeRetrievalRun.deleteMany({ where: { profile } });
  if (ids.length) await prisma.knowledgeDocument.deleteMany({ where: { id: { in: ids } } });
  await prisma.$disconnect();
});
