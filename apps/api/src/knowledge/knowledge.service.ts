import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { DocumentPatch, DocumentQuery, NewDocument } from './knowledge.controller';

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

  create(input: NewDocument) {
    return this.prisma.knowledgeDocument.create({ data: input });
  }

  update(id: string, input: DocumentPatch) {
    const { version, reviewed, ...data } = input;
    return this.prisma.$transaction(async tx => {
      const changed = await tx.knowledgeDocument.updateMany({
        where: { id, version },
        data: {
          ...data, version: { increment: 1 },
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
