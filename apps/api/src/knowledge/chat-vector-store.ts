import type { PrismaClient } from '@prisma/client';
import { cosine, hash, requestEmbeddings } from './embedding-core';
import { corpusChunks, Document } from './chat-corpus';

export const BGE_MODEL = 'BAAI/bge-large-zh-v1.5';
const revision = '79e7739b6ab944e86d6171e44d24c997fc1e0116';
const instruction = '为这个句子生成表示以用于检索相关文章：';
export function bgeConfig() {
  const url = new URL(process.env.BGE_BASE_URL || 'http://127.0.0.1:8001/v1');
  if (url.username || url.password || url.search || url.hash ||
      !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) {
    throw new Error('BGE_BASE_URL 当前仅支持本地 HTTP 推理服务');
  }
  const endpoint = `${url.href.replace(/\/$/, '')}/embeddings`;
  return {
    endpoint, model: BGE_MODEL,
    profile: hash(JSON.stringify([endpoint, BGE_MODEL, revision, 'cls-normalized', '360-60-v1', instruction])),
    pricePerMillion: 0, currency: 'CNY',
  };
}
function validate(vector: unknown): asserts vector is number[] {
  if (!Array.isArray(vector) || vector.length !== 1024 || vector.some(x => typeof x !== 'number' || !Number.isFinite(x)) ||
    !vector.some(x => x !== 0)) throw new Error('BGE 向量必须为有效的 1024 维数组');
}
export class ChatVectorStore {
  constructor(private readonly prisma: PrismaClient) {}
  async index(documents: Document[], signal?: AbortSignal) {
    const config = bgeConfig();
    const chunks = [...new Map(corpusChunks(documents).map(chunk => [chunk.textHash, chunk])).values()];
    const cached = await this.prisma.knowledgeChatVector.findMany({
      where: { profile: config.profile, textHash: { in: chunks.map(chunk => chunk.textHash) } },
      select: { textHash: true },
    });
    const present = new Set(cached.map(row => row.textHash));
    const missing = chunks.filter(chunk => !present.has(chunk.textHash));
    const started = performance.now();
    let tokens = 0;
    for (let offset = 0; offset < missing.length; offset += 8) {
      signal?.throwIfAborted();
      const batch = missing.slice(offset, offset + 8);
      const result = await requestEmbeddings(config, batch.map(chunk => chunk.text), signal, false);
      result.vectors.forEach(validate);
      await this.prisma.knowledgeChatVector.createMany({
        skipDuplicates: true,
        data: batch.map((chunk, i) => ({
          profile: config.profile, textHash: chunk.textHash, text: chunk.text, vector: result.vectors[i],
        })),
      });
      tokens += result.inputTokens ?? 0;
      console.log(`BGE index: ${Math.min(offset + batch.length, missing.length)}/${missing.length} new chunks`);
    }
    const result = { chunks: chunks.length, created: missing.length, reused: cached.length, inputTokens: tokens, elapsedMs: Math.round(performance.now() - started) };
    await this.prisma.knowledgeRetrievalRun.create({ data: {
      kind: 'chat_vector_index', status: 'success', model: config.model, profile: config.profile,
      elapsedMs: result.elapsedMs, inputTokens: tokens, estimatedCost: 0, currency: 'CNY', details: result,
    } });
    return result;
  }
  async search(documents: Document[], query: string, signal: AbortSignal) {
    const config = bgeConfig();
    const chunks = corpusChunks(documents);
    const cached = await this.prisma.knowledgeChatVector.findMany({
      where: { profile: config.profile, textHash: { in: chunks.map(chunk => chunk.textHash) } },
    });
    const vectors = new Map(cached.map(row => [row.textHash, row.vector]));
    if (chunks.some(chunk => !vectors.has(chunk.textHash))) throw new Error('索引缺失或文档已更新，请运行 pnpm knowledge:vector-index');
    const started = performance.now();
    // Query-only instruction recommended by BGE. Explicitly bound retrieval text.
    const result = await requestEmbeddings(config, [instruction + query.slice(0, 400)], signal, false);
    validate(result.vectors[0]);
    const ranked = chunks.map(chunk => {
      const vector = vectors.get(chunk.textHash);
      validate(vector);
      return { ...chunk, score: cosine(result.vectors[0], vector) };
    }).sort((a, b) => b.score - a.score || a.source.id.localeCompare(b.source.id));
    const threshold = Number(process.env.BGE_MIN_SCORE ?? 0.45);
    if (!Number.isFinite(threshold) || threshold < -1 || threshold > 1) throw new Error('BGE_MIN_SCORE 无效');
    const sources = ranked.filter(row => row.score >= threshold).slice(0, 20).map(row => row.source);
    const elapsedMs = Math.round(performance.now() - started);
    await this.prisma.knowledgeRetrievalRun.create({ data: {
      kind: 'chat_vector_query', status: 'success', model: config.model, profile: config.profile,
      elapsedMs, inputTokens: result.inputTokens, estimatedCost: 0, currency: 'CNY',
      details: { sourceIds: sources.map(source => source.id), threshold, topScore: ranked[0]?.score ?? null },
    } });
    return { sources, elapsedMs };
  }
}
