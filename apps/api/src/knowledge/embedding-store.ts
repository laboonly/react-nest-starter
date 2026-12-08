import { Prisma, PrismaClient } from '@prisma/client';
import {
  contentHash, cosine, EmbeddingConfig, embeddingConfig, requestEmbeddings, SPLITTER, splitDocument,
} from './embedding-core';

export class EmbeddingStore {
  constructor(private readonly prisma: PrismaClient) {}

  async prepare() {
    const documents = await this.prisma.knowledgeDocument.findMany();
    const copies = [];
    for (const document of documents) {
      const digest = contentHash(document);
      const copy = await this.prisma.knowledgeEmbeddingCopy.upsert({
        where: { documentId_contentHash_splitter: { documentId: document.id, contentHash: digest, splitter: SPLITTER } },
        update: {},
        create: {
          documentId: document.id, contentHash: digest, splitter: SPLITTER, title: document.title,
          chunks: { create: splitDocument(document.content) },
        },
        include: { _count: { select: { chunks: true } } },
      });
      copies.push({ documentId: document.id, copyId: copy.id, title: copy.title, chunks: copy._count.chunks });
    }
    return copies;
  }

  async status() {
    const documents = await this.prisma.knowledgeDocument.findMany();
    return Promise.all(documents.map(async document => {
      const copy = await this.prisma.knowledgeEmbeddingCopy.findUnique({
        where: { documentId_contentHash_splitter: {
          documentId: document.id, contentHash: contentHash(document), splitter: SPLITTER,
        } },
        include: { _count: { select: { chunks: true } }, indexes: { select: { profile: true, model: true, status: true, dimensions: true } } },
      });
      return {
        documentId: document.id, title: document.title,
        copyId: copy?.id ?? null, chunks: copy?._count.chunks ?? 0,
        state: copy ? 'prepared' : 'needs_prepare', indexes: copy?.indexes ?? [],
      };
    }));
  }

  private async embed(config: EmbeddingConfig, inputs: string[], kind: string, details: Prisma.InputJsonObject) {
    const started = performance.now();
    let result: Awaited<ReturnType<typeof requestEmbeddings>>;
    try {
      result = await requestEmbeddings(config, inputs);
    } catch {
      await this.prisma.knowledgeRetrievalRun.create({
        data: {
          kind, status: 'failed', model: config.model, profile: config.profile,
          elapsedMs: Math.round(performance.now() - started),
          details: { ...details, reason: 'provider_request_or_response_invalid', billingUnknown: true },
        },
      });
      throw new Error('Embedding 调用失败，失败记录已保存；请检查模型配置或服务。未自动重试，避免隐性重复计费。');
    }
    const estimatedCost = result.inputTokens === null || config.pricePerMillion === null
      ? null : result.inputTokens * config.pricePerMillion / 1_000_000;
    const run = await this.prisma.knowledgeRetrievalRun.create({
      data: {
        kind, status: 'success', model: config.model, profile: config.profile,
        elapsedMs: Math.round(performance.now() - started), inputTokens: result.inputTokens,
        estimatedCost, currency: config.currency,
        details: { ...details, inputCount: inputs.length, pricePerMillion: config.pricePerMillion },
      },
    });
    return { ...result, run };
  }

  async index() {
    const config = embeddingConfig();
    const copies = await this.prepare();
    const outcomes = [];
    for (const prepared of copies) {
      const copy = await this.prisma.knowledgeEmbeddingCopy.findUniqueOrThrow({
        where: { id: prepared.copyId }, include: { chunks: { orderBy: { ordinal: 'asc' } } },
      });
      const index = await this.prisma.knowledgeEmbeddingIndex.upsert({
        where: { copyId_profile: { copyId: copy.id, profile: config.profile } },
        update: {},
        create: { copyId: copy.id, profile: config.profile, model: config.model },
      });
      if (index.status === 'ready') {
        outcomes.push({ copyId: copy.id, status: 'already_ready' });
        continue;
      }
      // A crashed CLI's claim expires. Each request is capped at 30s, each batch at 16 chunks.
      const claim = await this.prisma.knowledgeEmbeddingIndex.updateMany({
        where: { id: index.id, OR: [
          { status: { in: ['pending', 'failed'] } },
          { status: 'indexing', updatedAt: { lt: new Date(Date.now() - 60 * 60_000) } },
        ] },
        data: { status: 'indexing' },
      });
      if (!claim.count) throw new Error('另一个进程正在处理该副本；异常退出后可在一小时后重试。');
      try {
        const vectors: number[][] = [];
        for (let offset = 0; offset < copy.chunks.length; offset += 16) {
          const batch = copy.chunks.slice(offset, offset + 16);
          const result = await this.embed(config, batch.map(chunk =>
            `${copy.title}\n${chunk.heading}\n${chunk.text}`), 'index_batch',
          { copyId: copy.id, offset, contentHash: copy.contentHash, splitter: copy.splitter });
          vectors.push(...result.vectors);
        }
        if (!vectors.length || vectors.some(vector => vector.length !== vectors[0].length)) {
          throw new Error('不同批次的向量维度不一致或文档为空');
        }
        await this.prisma.knowledgeEmbeddingIndex.update({
          where: { id: index.id },
          data: { status: 'ready', dimensions: vectors[0].length, vectors },
        });
        outcomes.push({ copyId: copy.id, status: 'ready', chunks: vectors.length });
      } catch (error) {
        await this.prisma.knowledgeEmbeddingIndex.update({ where: { id: index.id }, data: { status: 'failed' } });
        throw error;
      }
    }
    return outcomes;
  }

  async compare(query: string, expectedDocumentIds: string[] = [], limit = 5) {
    const config = embeddingConfig();
    const documents = await this.prisma.knowledgeDocument.findMany();
    if (!documents.length) throw new Error('知识库为空');
    if (expectedDocumentIds.some(id => !documents.some(document => document.id === id))) {
      throw new Error('标注的预期文档 ID 不存在');
    }
    // Compare only when both methods cover the same current corpus.
    const candidates = await this.prisma.knowledgeEmbeddingCopy.findMany({
      where: { splitter: SPLITTER },
      include: {
        chunks: { orderBy: { ordinal: 'asc' } },
        indexes: { where: { profile: config.profile, status: 'ready' } },
      },
    });
    const current = candidates.filter(copy =>
      documents.some(document => document.id === copy.documentId && contentHash(document) === copy.contentHash) &&
      copy.indexes.length > 0);
    if (current.length !== documents.length) throw new Error('当前模型的索引不完整或原文已修改，请先执行 knowledge:embed。');

    const keywordStarted = performance.now();
    const keywordRows = await this.prisma.knowledgeDocument.findMany({
      where: { OR: [{ title: { contains: query } }, { content: { contains: query } }, { evidence: { contains: query } }] },
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      take: limit,
      select: { id: true, title: true },
    });
    const keywordMs = performance.now() - keywordStarted;
    const vectorStarted = performance.now();
    const embedded = await this.embed(config, [query], 'query_embedding', { query });
    const rankingStarted = performance.now();
    const vectorRows = current.map(copy => {
      const vectors = copy.indexes[0].vectors as number[][];
      if (vectors.length !== copy.chunks.length) throw new Error('索引片段数量不一致');
      const matches = copy.chunks.map((chunk, i) => ({ chunk, score: cosine(embedded.vectors[0], vectors[i]) }));
      matches.sort((a, b) => b.score - a.score || a.chunk.ordinal - b.chunk.ordinal);
      const best = matches[0];
      return {
        id: copy.documentId, title: copy.title, copyId: copy.id, contentHash: copy.contentHash,
        score: best.score, chunkId: best.chunk.id, start: best.chunk.start, end: best.chunk.end,
        heading: best.chunk.heading, text: best.chunk.text,
      };
    }).sort((a, b) => b.score - a.score || a.id.localeCompare(b.id)).slice(0, limit);
    const rankingMs = performance.now() - rankingStarted;
    const vectorMs = performance.now() - vectorStarted;
    const metrics = (rows: { id: string }[]) => {
      if (!expectedDocumentIds.length) return null;
      const relevant = new Set(expectedDocumentIds);
      const matched = rows.filter(row => relevant.has(row.id)).length;
      const rank = rows.findIndex(row => relevant.has(row.id));
      return { hitAtK: matched > 0, recallAtK: matched / relevant.size, reciprocalRankAtK: rank < 0 ? 0 : 1 / (rank + 1) };
    };
    const result = {
      query, limit, corpusSize: documents.length, expectedDocumentIds,
      corpus: current.map(copy => ({ documentId: copy.documentId, contentHash: copy.contentHash })),
      model: config.model, profile: config.profile, splitter: SPLITTER,
      keyword: { elapsedMs: keywordMs, metrics: metrics(keywordRows), results: keywordRows, embeddingCost: 0 },
      vector: {
        elapsedMs: vectorMs, rankingMs, queryEmbeddingMs: embedded.run.elapsedMs,
        inputTokens: embedded.inputTokens, estimatedCost: embedded.run.estimatedCost,
        currency: config.currency, queryRunId: embedded.run.id, metrics: metrics(vectorRows), results: vectorRows,
      },
      timingScope: '关键词为数据库查询耗时；向量为已加载索引后的模型调用、用量入库和排序耗时。公共语料加载不计入，非完整 HTTP 延迟。',
      costScope: '仅模型输入费用估算；索引费用见 index_batch 记录。未计数据库、服务器与生成回答费用，失败请求费用未知。',
    };
    await this.prisma.knowledgeRetrievalRun.create({
      data: {
        kind: 'comparison', status: 'success', model: config.model, profile: config.profile,
        elapsedMs: Math.round(keywordMs + vectorMs),
        // Usage lives on query_embedding, not duplicated here.
        details: result,
      },
    });
    return result;
  }
}
