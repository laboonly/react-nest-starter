import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { DocumentPatch, DocumentQuery, NewDocument } from './knowledge.controller';
import { Prisma } from '@prisma/client';
import { editorMarkdown, validateEditorContent } from './editor-content';

@Injectable()
export class KnowledgeService {
  constructor(private readonly prisma: PrismaService) {}

  list(query: DocumentQuery) {
    return this.prisma.knowledgeDocument.findMany({
      take: query.limit,
      where: {
        ...(query.category && { category: query.category }),
        ...(query.favorite && { favorite: query.favorite === 'true' }),
        ...(query.q && { OR: [
          { title: { contains: query.q } },
          { content: { contains: query.q } },
          { evidence: { contains: query.q } },
        ] }),
      },
      select: {
        id: true, title: true, category: true, tags: true, evidence: true,
        favorite: true, reviewedAt: true, updatedAt: true, version: true,
      },
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
    });
  }

  async get(id: string) {
    const document = await this.prisma.knowledgeDocument.findUnique({ where: { id } });
    if (!document) throw new NotFoundException('文档不存在');
    return document;
  }

  async create(input: NewDocument) {
    const { editorContent, clientRequestId, ...data } = input;
    const converted = editorContent ? validateEditorContent(editorContent) : null;
    const create = {
      ...data, content: converted ? await editorMarkdown(converted.json) : data.content ?? '',
      ...(converted && { editorContent: converted.json as Prisma.InputJsonValue }),
    };
    if (clientRequestId) return this.prisma.knowledgeDocument.upsert({
      where: { sourceKey: `editor:${clientRequestId}` },
      create: { ...create, sourceKey: `editor:${clientRequestId}` }, update: {},
    });
    return this.prisma.knowledgeDocument.create({ data: create });
  }

  async update(id: string, input: DocumentPatch) {
    const { version, reviewed, editorContent, ...data } = input;
    const converted = editorContent ? validateEditorContent(editorContent) : null;
    const content = converted ? await editorMarkdown(converted.json) : undefined;
    return this.prisma.$transaction(async tx => {
      const changed = await tx.knowledgeDocument.updateMany({
        where: { id, version },
        data: {
          ...data, version: { increment: 1 },
          ...(converted ? { content, editorContent: converted.json as Prisma.InputJsonValue }
            : data.content !== undefined ? { editorContent: Prisma.DbNull } : {}),
          ...(reviewed !== undefined && { reviewedAt: reviewed ? new Date() : null }),
        },
      });
      if (!changed.count) {
        const exists = await tx.knowledgeDocument.findUnique({ where: { id } });
        if (!exists) throw new NotFoundException('文档不存在');
        throw new ConflictException('文档已在其他页面更新。请保留草稿并重新读取最新版本后合并。');
      }
      return tx.knowledgeDocument.findUniqueOrThrow({ where: { id } });
    });
  }
}
