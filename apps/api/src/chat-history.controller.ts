import { Body, ConflictException, Controller, Get, Injectable, NotFoundException, Param, Post, Put, UseGuards } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { PrismaService } from './prisma/prisma.service';
import { KnowledgeLocalGuard } from './knowledge/knowledge.controller';
import { ZodValidationPipe } from './common/pipes/zod-validation.pipe';
import { image } from './chat.schema';

const create = z.object({ id: z.string().uuid(), title: z.string().min(1).max(100) }).strict();
const retrieval = z.object({
  mode: z.enum(['keyword', 'hybrid']),
  notice: z.string().max(500).optional(),
  sources: z.array(z.object({
    id: z.string().max(300), title: z.string().max(500), heading: z.string().max(2000),
    version: z.string().max(100), url: z.string().max(500).regex(/^\/(?:knowledge\?id=[a-zA-Z0-9%_-]+|project(?:#progress)?)$/),
    evidence: z.string().max(5000), excerpt: z.string().max(1200),
  })).max(6),
});
const record = z.object({
  id: z.string().uuid(), role: z.enum(['user', 'assistant']),
  content: z.string().max(200000),
  status: z.enum(['streaming', 'complete', 'stopped', 'error']),
  error: z.string().max(2000).optional(),
  images: z.array(image).max(2).optional(),
  knowledge: z.boolean().optional(),
  retrieval: retrieval.optional(),
}).strict();
const write = z.object({
  version: z.number().int().nonnegative(),
  from: z.number().int().nonnegative().max(100000),
  messages: z.tuple([record, record]),
}).strict().refine(value => value.from % 2 === 0 && value.messages[0].role === 'user' &&
  value.messages[1].role === 'assistant' && !value.messages[1].images?.length &&
  value.messages[0].id !== value.messages[1].id);

@Injectable()
export class ChatHistoryService {
  constructor(private readonly prisma: PrismaService) {}
  list() {
    return this.prisma.chatSession.findMany({ orderBy: { updatedAt: 'desc' }, take: 100 });
  }
  async get(id: string) {
    const session = await this.prisma.chatSession.findUnique({ where: { id }, include: { messages: { orderBy: { ordinal: 'asc' } } } });
    if (!session) throw new NotFoundException('会话不存在');
    return { ...session, messages: session.messages.map(row => row.payload) };
  }
  create(input: z.infer<typeof create>) {
    return this.prisma.chatSession.upsert({ where: { id: input.id }, create: input, update: {} });
  }
  async save(id: string, input: z.infer<typeof write>) {
    return this.prisma.$transaction(async tx => {
      const changed = await tx.chatSession.updateMany({
        where: { id, version: input.version }, data: { version: { increment: 1 } },
      });
      if (!changed.count) throw new ConflictException('会话已在其他页面更新，请刷新后再试；当前内容可先导出');
      const count = await tx.chatRecord.count({ where: { sessionId: id } });
      if (input.from !== count && input.from !== count - 2) throw new ConflictException('只能追加或更新最后一轮对话');
      await tx.chatRecord.deleteMany({ where: { sessionId: id, ordinal: { gte: input.from } } });
      await tx.chatRecord.createMany({ data: input.messages.map((payload, index) => ({
        id: payload.id, sessionId: id, ordinal: input.from + index, payload: payload as Prisma.InputJsonObject,
      })) });
      return { version: input.version + 1 };
    });
  }
}

@Controller('chat/sessions')
@UseGuards(KnowledgeLocalGuard)
export class ChatHistoryController {
  constructor(private readonly history: ChatHistoryService) {}
  @Get() list() { return this.history.list(); }
  @Get(':id') get(@Param('id') id: string) { return this.history.get(id); }
  @Post() create(@Body(new ZodValidationPipe(create)) input: z.infer<typeof create>) { return this.history.create(input); }
  @Put(':id') save(@Param('id') id: string, @Body(new ZodValidationPipe(write)) input: z.infer<typeof write>) { return this.history.save(id, input); }
}
