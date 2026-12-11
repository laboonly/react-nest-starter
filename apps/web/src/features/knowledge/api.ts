export const categories = ['项目经验', '技术知识', '面试复盘', '学习计划', '实战记录'] as const;
export interface KnowledgeDocument {
  id: string;
  title: string;
  content: string;
  editorContent?: import('@tiptap/core').JSONContent | null;
  category: string;
  tags: string[];
  evidence: string;
  source: string | null;
  favorite: boolean;
  reviewedAt: string | null;
  updatedAt: string;
  version: number;
}
export type DocumentSummary = Omit<KnowledgeDocument, 'content' | 'source' | 'editorContent'>;
export type DocumentInput = Pick<KnowledgeDocument, 'title' | 'content' | 'category' | 'tags' | 'evidence'>;

export async function request<T>(path = '', init: RequestInit = {}): Promise<T> {
  const response = await fetch(`/api/knowledge${path}`, {
    ...init,
    signal: init?.signal ?? AbortSignal.timeout(15_000),
    headers: { 'Content-Type': 'application/json', ...init.headers },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new KnowledgeError(typeof body?.message === 'string' ? body.message : `请求失败（${response.status}），请检查输入、API 和数据库。`, response.status);
  }
  return response.json();
}

export class KnowledgeError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

export function downloadMarkdown(title: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/markdown;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${title.replace(/[\\/:*?"<>|]/g, '_')}.md`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
