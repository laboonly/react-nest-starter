import { z } from 'zod';

export const categories = ['项目经验', '技术知识', '面试复盘', '学习计划', '实战记录'] as const;
const summary = z.object({
  id: z.string().min(1).max(191),
  title: z.string().max(200),
  category: z.string().max(40),
  tags: z.array(z.string().max(30)).max(12),
  evidence: z.string().max(255),
  favorite: z.boolean(),
  reviewedAt: z.string().datetime().nullable(),
  updatedAt: z.string().datetime(),
  version: z.number().int().positive(),
});
const detail = summary.extend({
  content: z.string().max(500_000),
  source: z.string().max(255).nullable(),
});

export class KnowledgeApiError extends Error {
  constructor(public readonly code: string, message: string) { super(message); }
}

export function readConfig(env: NodeJS.ProcessEnv = process.env) {
  const base = new URL(env.KNOWLEDGE_API_URL ?? 'http://127.0.0.1:3000/api/');
  if (!['http:', 'https:'].includes(base.protocol) ||
      !['localhost', '127.0.0.1', '[::1]'].includes(base.hostname) ||
      base.username || base.password || base.search || base.hash) {
    throw new Error('KNOWLEDGE_API_URL must be a loopback HTTP(S) URL without credentials, query or fragment.');
  }
  if (!base.pathname.endsWith('/')) base.pathname += '/';
  const timeoutMs = z.coerce.number().int().min(100).max(60_000)
    .parse(env.KNOWLEDGE_API_TIMEOUT_MS ?? 10_000);
  return { base, timeoutMs };
}

export class KnowledgeApi {
  constructor(private readonly config = readConfig()) {}

  private async get<T>(path: string, schema: z.ZodType<T>, signal?: AbortSignal): Promise<T> {
    const controller = new AbortController();
    const cancel = () => controller.abort();
    signal?.addEventListener('abort', cancel, { once: true });
    if (signal?.aborted) cancel();
    const timer = setTimeout(cancel, this.config.timeoutMs);
    try {
      const response = await fetch(new URL(path, this.config.base), {
        method: 'GET',
        headers: { Accept: 'application/json' },
        redirect: 'error',
        signal: controller.signal,
      });
      if (!response.ok) {
        const messages: Record<number, string> = {
          400: '知识库拒绝了查询参数。',
          401: '知识库需要身份认证。',
          403: '知识库拒绝访问。当前生产环境保护仍然生效，请勿绕过。',
          404: '文档不存在，请重新搜索。',
          429: '知识库请求过于频繁，请稍后再试。',
        };
        await response.body?.cancel();
        throw new KnowledgeApiError(`HTTP_${response.status}`, messages[response.status] ?? '知识库服务异常，请检查 API 和数据库。');
      }
      // Keep a malformed upstream response from consuming unbounded memory.
      const reader = response.body?.getReader();
      if (!reader) throw new KnowledgeApiError('INVALID_RESPONSE', '知识库返回了空响应。');
      const chunks: Uint8Array[] = [];
      let bytes = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > 4 * 1024 * 1024) {
          await reader.cancel();
          throw new KnowledgeApiError('RESPONSE_TOO_LARGE', '知识库响应过大，请缩小查询范围。');
        }
        chunks.push(value);
      }
      const parsed = schema.safeParse(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      if (!parsed.success) throw new KnowledgeApiError('INVALID_RESPONSE', '知识库响应不符合接口约定。');
      return parsed.data;
    } catch (error) {
      if (error instanceof KnowledgeApiError) throw error;
      if (controller.signal.aborted) {
        throw new KnowledgeApiError(signal?.aborted ? 'CANCELLED' : 'TIMEOUT', '知识库请求已取消或超时。');
      }
      if (error instanceof SyntaxError) throw new KnowledgeApiError('INVALID_RESPONSE', '知识库未返回有效 JSON。');
      throw new KnowledgeApiError('UNAVAILABLE', '无法连接知识库，请确认 NestJS API 已启动，地址正确且未发生重定向。');
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
    }
  }

  search(input: { query: string; category?: string; limit: number }, signal?: AbortSignal) {
    const params = new URLSearchParams({ q: input.query, limit: String(input.limit) });
    if (input.category) params.set('category', input.category);
    return this.get(`knowledge?${params}`, z.array(summary).max(input.limit), signal);
  }

  document(id: string, signal?: AbortSignal) {
    return this.get(`knowledge/${encodeURIComponent(id)}`, detail, signal);
  }
}
