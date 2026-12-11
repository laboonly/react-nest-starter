import { BadRequestException } from '@nestjs/common';
import { getSchema, type JSONContent } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import { TableKit } from '@tiptap/extension-table';
import { z } from 'zod';

const extensions = [StarterKit.configure({ heading: { levels: [1, 2, 3] }, underline: false }), TaskList, TaskItem.configure({ nested: true }), TableKit];
const schema = getSchema(extensions);
// Preserve native import under the API's CommonJS compilation (marked is ESM).
const loadMarkdown = new Function('return import("@tiptap/markdown")') as () => Promise<typeof import('@tiptap/markdown')>;
let manager: Promise<import('@tiptap/markdown').MarkdownManager> | undefined;
export async function editorMarkdown(json: JSONContent) {
  manager ??= loadMarkdown().then(({ MarkdownManager }) => new MarkdownManager({ extensions }));
  const content = (await manager).serialize(json);
  if (content.length > 500_000) throw new BadRequestException('正文过长');
  return content;
}
export const editorContentSchema = z.record(z.unknown()).superRefine((value, context) => {
  try { validateEditorContent(value); } catch {
    context.addIssue({ code: z.ZodIssueCode.custom, message: '文档结构、链接或大小不合法' });
  }
});

export function validateEditorContent(value: unknown): { json: JSONContent } {
  try {
    if (JSON.stringify(value).length > 2_000_000) throw new Error('size');
    let count = 0;
    function walk(node: any, depth: number) {
      if (++count > 30000 || depth > 40 || !node || typeof node.type !== 'string') throw new Error('structure');
      const spec = schema.nodes[node.type] || schema.marks[node.type];
      if (!spec) throw new Error('node');
      const allowed = Object.keys(spec.spec.attrs || {});
      for (const key of Object.keys(node.attrs || {})) if (!allowed.includes(key)) throw new Error('attribute');
      for (const key of Object.keys(node)) if (!['type', 'attrs', 'text', 'marks', 'content'].includes(key)) throw new Error('field');
      if (node.type === 'codeBlock' && node.attrs?.language != null && (typeof node.attrs.language !== 'string' || !/^[a-zA-Z0-9_+-]{1,40}$/.test(node.attrs.language))) throw new Error('language');
      if (node.type === 'taskItem' && typeof node.attrs?.checked !== 'boolean') throw new Error('checked');
      if (node.type === 'orderedList' && node.attrs?.start !== undefined && (!Number.isInteger(node.attrs.start) || node.attrs.start < 1)) throw new Error('start');
      if (node.type === 'heading' && ![1, 2, 3].includes(node.attrs?.level)) throw new Error('heading');
      if (node.type === 'link' && !/^(https?:\/\/|mailto:|tel:|\/(?!\/)|#)/i.test(node.attrs?.href || '')) throw new Error('link');
      if (node.type === 'link' && /[\u0000-\u0020\\]/.test(node.attrs?.href || '')) throw new Error('link');
      if (['tableCell', 'tableHeader'].includes(node.type)) {
        for (const key of ['colspan', 'rowspan']) if (node.attrs?.[key] !== undefined && node.attrs[key] !== 1) throw new Error('merged cell');
        if (node.attrs?.align != null && !['left', 'right', 'center'].includes(node.attrs.align)) throw new Error('alignment');
        const widths = node.attrs?.colwidth;
        if (widths != null && (!Array.isArray(widths) || widths.length !== 1 || !widths.every(n => Number.isInteger(n) && n > 0 && n <= 2000))) throw new Error('width');
      }
      for (const child of node.content || []) walk(child, depth + 1);
      for (const mark of node.marks || []) walk(mark, depth + 1);
    }
    walk(value, 0);
    const doc = schema.nodeFromJSON(value);
    if (doc.type.name !== 'doc') throw new Error('root');
    doc.check();
    const json = doc.toJSON() as JSONContent;
    return { json };
  } catch { throw new BadRequestException('文档结构、链接或大小不合法'); }
}
