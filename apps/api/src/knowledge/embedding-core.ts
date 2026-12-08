import { createHash } from 'node:crypto';
import { z } from 'zod';

export const SPLITTER = 'markdown-1200-160-v1';
export const hash = (value: string) => createHash('sha256').update(value).digest('hex');
export const contentHash = (document: { title: string; content: string }) =>
  hash(JSON.stringify([document.title, document.content]));

// Offsets refer to the untouched Markdown's UTF-16 positions.
export function splitDocument(content: string, size = 1200, overlap = 160) {
  if (size < 2 || overlap < 0 || overlap >= size) throw new Error('无效分块参数');
  const sections: { start: number; end: number; heading: string }[] = [];
  const headings: string[] = [];
  let start = 0;
  let heading = '';
  let fence: string | undefined;
  for (const match of content.matchAll(/^.*(?:\r?\n|$)/gm)) {
    const line = match[0];
    const boundary = line.match(/^ {0,3}(`{3,}|~{3,})/);
    if (boundary) {
      if (!fence) fence = boundary[1];
      else if (boundary[1][0] === fence[0] && boundary[1].length >= fence.length) fence = undefined;
    }
    const h = !fence && line.match(/^(#{1,6})[ \t]+(.+?)\s*$/);
    if (!h) continue;
    const offset = match.index!;
    if (offset > start) sections.push({ start, end: offset, heading });
    headings.length = h[1].length - 1;
    headings.push(h[2]);
    heading = headings.filter(Boolean).join(' / ');
    start = offset;
  }
  if (start < content.length) sections.push({ start, end: content.length, heading });

  const chunks: { ordinal: number; start: number; end: number; heading: string; text: string }[] = [];
  const safeBoundary = (offset: number) =>
    offset > 0 && /[\uD800-\uDBFF]/.test(content[offset - 1]) ? offset - 1 : offset;
  for (const section of sections) {
    let offset = section.start;
    while (offset < section.end) {
      let end = safeBoundary(Math.min(offset + size, section.end));
      if (end < section.end) {
        const paragraph = content.lastIndexOf('\n\n', end - 1);
        if (paragraph > offset + size / 2) end = paragraph + 2;
      }
      const text = content.slice(offset, end);
      if (text.trim()) chunks.push({ ordinal: chunks.length, start: offset, end, heading: section.heading, text });
      if (end === section.end) break;
      offset = safeBoundary(end - overlap);
    }
  }
  return chunks;
}

export function cosine(a: number[], b: number[]) {
  if (!a.length || a.length !== b.length) throw new Error('向量维度不一致');
  const norm = (v: number[]) => Math.hypot(...v);
  const denominator = norm(a) * norm(b);
  if (!denominator || !Number.isFinite(denominator)) throw new Error('无效向量');
  return a.reduce((sum, value, i) => sum + value * b[i], 0) / denominator;
}

export function embeddingConfig() {
  const model = z.string().min(1).max(200).parse(process.env.EMBEDDING_MODEL);
  const url = new URL(z.string().url().parse(process.env.EMBEDDING_BASE_URL));
  if (url.username || url.password || url.search || url.hash ||
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))) {
    throw new Error('Embedding 地址必须为 HTTPS 或本地 HTTP，且不能包含凭据或查询参数');
  }
  const endpoint = `${url.href.replace(/\/$/, '')}/embeddings`;
  const price = process.env.EMBEDDING_PRICE_PER_MILLION;
  const pricePerMillion = price === undefined || price === '' ? null : z.coerce.number().finite().nonnegative().parse(price);
  const currency = pricePerMillion === null ? null : z.string().min(1).max(10).parse(process.env.EMBEDDING_CURRENCY);
  return { model, endpoint, profile: hash(JSON.stringify([endpoint, model])), pricePerMillion, currency };
}

export type EmbeddingConfig = ReturnType<typeof embeddingConfig>;
const vectorSchema = z.array(z.number().finite()).min(1).max(65536)
  .refine(vector => vector.some(value => value !== 0), '不能返回全零向量');
const responseSchema = z.object({
  data: z.array(z.object({ index: z.number().int().nonnegative(), embedding: vectorSchema })),
  usage: z.object({ prompt_tokens: z.number().int().nonnegative() }).optional(),
});

export async function requestEmbeddings(config: EmbeddingConfig, input: string[], signal?: AbortSignal, useApiKey = true) {
  const response = await fetch(config.endpoint, {
    method: 'POST',
    redirect: 'error',
    headers: {
      'Content-Type': 'application/json',
      ...(useApiKey && process.env.EMBEDDING_API_KEY ? { Authorization: `Bearer ${process.env.EMBEDDING_API_KEY}` } : {}),
    },
    body: JSON.stringify({ model: config.model, input, encoding_format: 'float' }),
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(30_000)]) : AbortSignal.timeout(30_000),
  });
  // Do not include provider bodies or credentials in errors.
  if (!response.ok) throw new Error(`Embedding 请求失败：HTTP ${response.status}`);
  const result = responseSchema.parse(await response.json());
  const rows = result.data.sort((a, b) => a.index - b.index);
  if (rows.length !== input.length || rows.some((row, i) => row.index !== i || row.embedding.length !== rows[0].embedding.length)) {
    throw new Error('Embedding 返回的数量、序号或维度不一致');
  }
  return { vectors: rows.map(row => row.embedding), inputTokens: result.usage?.prompt_tokens ?? null };
}
