import 'dotenv/config';
import { strict as assert } from 'node:assert';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { bgeConfig, ChatVectorStore } from '../src/knowledge/chat-vector-store';
import { corpusChunks, Document } from '../src/knowledge/chat-corpus';
import { splitDocument } from '../src/knowledge/embedding-core';
import { fuseSources } from '../src/knowledge/chat-retrieval.service';

const prisma = new PrismaClient();
let profile: string | undefined;
let calls = 0;
let bad = false;
let lastInput: string[] = [];
const server = createServer(async (request, response) => {
  let body = '';
  for await (const chunk of request) body += chunk;
  lastInput = JSON.parse(body).input;
  calls++;
  response.setHeader('Content-Type', 'application/json');
  response.end(JSON.stringify({
    data: lastInput.map((text, index) => ({
      index, embedding: bad ? [1, 0] : Array.from({ length: 1024 }, (_, i) =>
        i === (/编辑|代码|诊断/.test(text) ? 0 : 1) ? 1 : 0),
    })),
    usage: { prompt_tokens: lastInput.length * 10 },
  }));
});
async function main() {
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  process.env.BGE_BASE_URL = `http://127.0.0.1:${address.port}/v1`;
  process.env.BGE_MIN_SCORE = '0.55';
  profile = bgeConfig().profile;
  const docs: Document[] = ['编辑器诊断标记', '水果生长周期'].map((content, i) => ({
    id: `test-${i}`, title: randomUUID(), content, evidence: '临时测试', version: 'v1', url: `/knowledge?id=test-${i}`,
  }));
  const store = new ChatVectorStore(prisma);
  const first = await store.index(docs);
  assert.equal(first.created, 2);
  assert.ok(lastInput.every(text => !text.startsWith('为这个句子')));
  const before = calls;
  assert.equal((await store.index(docs)).created, 0);
  assert.equal(calls, before);
  const result = await store.search(docs, '代码错误', new AbortController().signal);
  assert.equal(result.sources[0].id, 'test-0:0');
  assert.ok(lastInput[0].startsWith('为这个句子生成表示以用于检索相关文章：'));
  const merged = fuseSources([corpusChunks(docs)[1].source], result.sources);
  assert.equal(new Set(merged.map(source => source.id)).size, merged.length);
  docs[0].content = '已更新的诊断说明';
  await assert.rejects(() => store.search(docs, '诊断', new AbortController().signal), /索引缺失/);
  assert.equal((await store.index(docs)).created, 1);
  bad = true;
  await assert.rejects(() => store.search(docs, '诊断', new AbortController().signal), /1024/);
  const text = '😀中文'.repeat(1000);
  const chunks = splitDocument(text, 360, 60);
  assert.equal(chunks.at(-1)!.end, text.length);
  chunks.forEach((chunk, i) => {
    assert.ok(chunk.text.length <= 360);
    assert.ok(!/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/.test(chunk.text));
    if (i) assert.ok(chunk.start <= chunks[i - 1].end);
  });
  console.log('BGE index tests passed: database caching, query-only instruction, latest-content hashes, 1024 dimensions, fusion, Unicode coverage.');
}
void main().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
  server.close();
  if (profile) {
    await prisma.knowledgeChatVector.deleteMany({ where: { profile } });
    await prisma.knowledgeRetrievalRun.deleteMany({ where: { profile } });
  }
  await prisma.$disconnect();
});
