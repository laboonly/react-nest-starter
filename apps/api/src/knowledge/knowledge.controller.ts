import {
  Body, CanActivate, Controller, ExecutionContext, ForbiddenException,
  Get, Injectable, Param, Patch, Post, Query, UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { KnowledgeService } from './knowledge.service';
import { editorContentSchema } from './editor-content';

const text = z.string().trim();
const fields = z.object({
  title: text.min(1).max(200),
  content: z.string().max(500_000).optional(),
  editorContent: editorContentSchema.optional(),
  category: z.enum(['项目经验', '技术知识', '面试复盘', '学习计划', '实战记录']),
  tags: z.array(text.min(1).max(30)).max(12),
  evidence: text.min(1).max(255),
});
const patch = fields.partial().extend({
  version: z.number().int().positive(),
  favorite: z.boolean().optional(),
  reviewed: z.boolean().optional(),
}).strict();
const createFields = fields.extend({ clientRequestId: z.string().uuid().optional() }).strict()
  .refine(value => value.editorContent || value.content?.trim(), '正文不能为空');
const query = z.object({
  q: text.max(200).optional(),
  category: text.max(40).optional(),
  favorite: z.enum(['true', 'false']).optional(),
  limit: z.coerce.number().int().min(1).max(20).optional(),
}).strict();
export type NewDocument = z.infer<typeof createFields>;
export type DocumentPatch = z.infer<typeof patch>;
export type DocumentQuery = z.infer<typeof query>;

// Until account authentication is added, personal notes must not be exposed in production.
@Injectable()
export class KnowledgeLocalGuard implements CanActivate {
  canActivate(_context: ExecutionContext) {
    if (process.env.NODE_ENV === 'production') {
      throw new ForbiddenException('个人知识库尚未接入账号认证，生产环境暂不开放。');
    }
    return true;
  }
}

@Controller('knowledge')
@UseGuards(KnowledgeLocalGuard)
export class KnowledgeController {
  constructor(private readonly knowledge: KnowledgeService) {}

  @Get()
  list(@Query(new ZodValidationPipe(query)) input: DocumentQuery) {
    return this.knowledge.list(input);
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.knowledge.get(id);
  }

  @Post()
  create(@Body(new ZodValidationPipe(createFields)) input: NewDocument) {
    return this.knowledge.create(input);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body(new ZodValidationPipe(patch)) input: DocumentPatch) {
    return this.knowledge.update(id, input);
  }
}
