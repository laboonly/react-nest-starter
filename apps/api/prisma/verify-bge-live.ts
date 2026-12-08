import 'dotenv/config';
import { strict as assert } from 'node:assert';
import { PrismaClient } from '@prisma/client';
import { bgeConfig, ChatVectorStore } from '../src/knowledge/chat-vector-store';
import { loadCorpus } from '../src/knowledge/chat-corpus';
import { cosine, requestEmbeddings } from '../src/knowledge/embedding-core';
import { ChatRetrievalService } from '../src/knowledge/chat-retrieval.service';
import type { PrismaService } from '../src/prisma/prisma.service';

const prisma = new PrismaClient();
async function main() {
  const config = bgeConfig();
  const instruction = '为这个句子生成表示以用于检索相关文章：';
  const encoded = await requestEmbeddings(config, [
    instruction + '输入框下方的红色波浪线如何表示代码错误？',
    '编辑器通过 LSP 接收诊断信息，使用 CodeMirror lint 在代码中标记错误位置。',
    '水果在适宜的温度和水分条件下生长成熟。',
  ], undefined, false);
  for (const vector of encoded.vectors) {
    assert.equal(vector.length, 1024);
    assert.ok(Math.abs(Math.hypot(...vector) - 1) < 0.001);
  }
  const related = cosine(encoded.vectors[0], encoded.vectors[1]);
  const unrelated = cosine(encoded.vectors[0], encoded.vectors[2]);
  assert.ok(related > unrelated);
  const rejected = await fetch(config.endpoint, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: config.model, input: ['中文'.repeat(600)] }),
    signal: AbortSignal.timeout(30000),
  });
  assert.equal(rejected.status, 422);
  const documents = await loadCorpus(prisma);
  const query = '编辑代码时那些红色波浪线，错误位置是怎样从语言服务传到页面上的？';
  const vector = await new ChatVectorStore(prisma).search(documents, query, new AbortController().signal);
  assert.ok(vector.sources.some(source => /CodeMirror/.test(source.title)));
  for (const unrelatedQuery of ['火星大气中甲烷的季节性变化有何成因？', '番茄牛腩应该炖多久？']) {
    const unrelatedResult = await new ChatVectorStore(prisma).search(documents, unrelatedQuery, new AbortController().signal);
    assert.equal(unrelatedResult.sources.length, 0);
  }
  const hybrid = await new ChatRetrievalService(prisma as PrismaService).retrieve(query, '', new AbortController().signal);
  assert.equal(hybrid.mode, 'hybrid');
  console.log(JSON.stringify({
    model: config.model, dimensions: 1024, normalized: true, rejectsOverlongInput: true,
    relatedSimilarity: related, unrelatedSimilarity: unrelated,
    vectorQueryMs: vector.elapsedMs, mode: hybrid.mode,
    sources: hybrid.sources.map(source => ({ title: source.title, heading: source.heading })),
  }, null, 2));
}
void main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
