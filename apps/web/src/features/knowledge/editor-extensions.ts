import StarterKit from '@tiptap/starter-kit';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import { TableKit } from '@tiptap/extension-table';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import { Markdown } from '@tiptap/markdown';
import { common, createLowlight } from 'lowlight';

export const extensions = [
  StarterKit.configure({ heading: { levels: [1, 2, 3] }, underline: false, codeBlock: false, link: { openOnClick: false } }),
  TaskList, TaskItem.configure({ nested: true, HTMLAttributes: { 'data-type': 'taskItem' } }),
  TableKit.configure({ table: { resizable: false, renderWrapper: true } }),
  CodeBlockLowlight.configure({ lowlight: createLowlight(common) }), Markdown,
];
