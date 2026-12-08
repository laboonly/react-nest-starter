import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { loadCorpus } from '../src/knowledge/chat-corpus';
import { ChatVectorStore } from '../src/knowledge/chat-vector-store';

const prisma = new PrismaClient();
async function main() {
  const result = await new ChatVectorStore(prisma).index(await loadCorpus(prisma));
  console.log(JSON.stringify(result, null, 2));
}
void main().catch(() => {
  console.error('BGE 索引失败；已完成批次保留。请检查数据库、embedding:serve 与模型输入长度，再运行本命令。');
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
