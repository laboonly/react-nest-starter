import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { PrismaClient } from '@prisma/client';
import { hash, splitDocument } from './embedding-core';

export type Document = { id: string; title: string; content: string; evidence: string; version: string; url: string };
export type KnowledgeSource = {
  id: string; title: string; heading: string; version: string; url: string;
  evidence: string; excerpt: string;
};
export function corpusChunks(documents: Document[]) {
  return documents.flatMap(document => splitDocument(document.content, 360, 60).map(chunk => {
    const text = `${document.title.slice(0, 50)}\n${chunk.heading.slice(0, 50)}\n${chunk.text}`;
    const source: KnowledgeSource = {
      id: `${document.id}:${chunk.ordinal}`, title: document.title, heading: chunk.heading,
      version: document.version, url: document.url, evidence: document.evidence, excerpt: chunk.text,
    };
    return { documentId: document.id, text, textHash: hash(text), source };
  }));
}
export async function loadCorpus(prisma: PrismaClient): Promise<Document[]> {
  const rows = await prisma.knowledgeDocument.findMany({
    select: { id: true, title: true, content: true, evidence: true, version: true },
  });
  const documents: Document[] = rows.map(row => ({
    ...row, version: `v${row.version}`, url: `/knowledge?id=${encodeURIComponent(row.id)}`,
  }));
  // Explicit allowlist, never arbitrary paths, code or credentials.
  for (const file of ['项目说明.md', '项目实现进度与计划.md']) {
    const content = await readFile(resolve(__dirname, '../../../../docs', file), 'utf8');
    documents.push({
      id: `project:${file}`, title: file.replace(/\.md$/, ''), content,
      evidence: '当前项目文档；已实现状态与后续计划以正文区分。', version: hash(content).slice(0, 12),
      url: file === '项目说明.md' ? '/project' : '/project#progress',
    });
  }
  return documents;
}
