import 'dotenv/config';
import { parseArgs } from 'node:util';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { EmbeddingStore } from '../src/knowledge/embedding-store';

const prisma = new PrismaClient();
async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { query: { type: 'string' }, expected: { type: 'string', multiple: true }, limit: { type: 'string' } },
  });
  const store = new EmbeddingStore(prisma);
  let result: unknown;
  switch (positionals[0]) {
    case 'prepare': result = await store.prepare(); break;
    case 'status': result = await store.status(); break;
    case 'index': result = await store.index(); break;
    case 'compare': result = await store.compare(
      z.string().trim().min(1).max(200).parse(values.query),
      values.expected ?? [],
      z.coerce.number().int().min(1).max(20).parse(values.limit ?? 5),
    ); break;
    default: throw new Error('命令：prepare | status | index | compare --query "问题" [--expected 文档ID] [--limit 5]');
  }
  console.log(JSON.stringify(result, null, 2));
}
main().catch(error => {
  // Prisma and network error details may contain connection strings.
  console.error(error instanceof z.ZodError
    ? '输入或模型配置不完整，请检查参数及 EMBEDDING_* 环境变量。'
    : error instanceof Error && !('code' in error) ? error.message : '数据库操作失败，请检查数据库连接及迁移状态。');
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
