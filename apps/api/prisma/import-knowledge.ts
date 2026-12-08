import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const prisma = new PrismaClient();
const root = resolve(__dirname, '../../..');
const sources = [
  { key: 'chat-code-tools-troubleshooting', file: 'docs/knowledge/AI聊天代码工具问题与修复记录.md',
    title: 'AI 聊天代码工具：问题与修复记录', category: '实战记录',
    tags: ['Tool Calling', '多模态', '问题复盘', 'Agent'],
    evidence: '当前学习项目中由 Codex 辅助完成的排查与测试记录；区分已确认原因、补强措施与待办，不代表历史工作贡献。' },
  { key: 'codemirror-review', file: 'docs/knowledge/CodeMirror协同编辑与AI诊断复习-2026-11-05.md',
    title: 'CodeMirror 协同编辑与 AI 诊断', category: '项目经验',
    tags: ['Clacky AI', 'CodeMirror', 'LSP'], evidence: '历史源码阅读笔记；代码能力不等于个人贡献，未核实部分以原文说明为准。' },
  { key: 'apitable-review', file: 'docs/knowledge/APITable项目面试复习路线.md',
    title: 'APITable 项目面试复习路线', category: '项目经验',
    tags: ['APITable', 'Canvas', '性能'], evidence: '历史源码阅读与复习建议；性能数字及个人负责范围仍需本人确认。' },
  { key: 'agent-interview', file: 'docs/knowledge/快手AI全栈开发商业化（偏前端）面试题.md',
    title: 'AI 全栈面试题：Agent 与工程实践', category: '面试复盘',
    tags: ['Agent', '面试', '全栈'], evidence: '用户提供的面试题转录；不代表本人已实现题目中的方案。' },
  { key: 'agent-plan', file: 'docs/Agent全栈求职学习计划.md',
    title: 'Agent 全栈求职学习计划', category: '学习计划',
    tags: ['Agent', 'RAG', '求职'], evidence: '学习规划与建议，计划中功能不代表已经完成。' },
  { key: 'frontend-foundations', file: 'docs/knowledge/前端与全栈基础复习索引.md',
    title: '前端与全栈基础复习索引', category: '技术知识',
    tags: ['React', 'TypeScript', '异步'], evidence: '根据对话中已复习主题重新整理的教学摘要，不是历史逐字稿。' },
  { key: 'canvas-discussion', file: 'docs/knowledge/Canvas表格交互与性能复盘.md',
    title: 'Canvas 表格交互与性能复盘', category: '项目经验',
    tags: ['Canvas', '输入法', '性能'], evidence: '区分用户原话与教学补充；尚未用源码重新核实具体实现。' },
  { key: 'bge-hybrid-rag', file: 'docs/knowledge/BGE向量化与混合检索RAG实战总结.md',
    title: 'BGE 向量化与混合检索 RAG 实战总结', category: '实战记录',
    tags: ['BGE', 'Embedding', 'RAG', '混合检索'], evidence: '当前个人学习项目中由 Codex 辅助完成的实现与验证记录；不代表历史工作贡献或已掌握全部技术，性能数字仅为本机少量历史样本。' },
];

async function main() {
  for (const item of sources) {
    const content = await readFile(resolve(root, item.file), 'utf8');
    const sourceHash = createHash('sha256').update(content).digest('hex');
    // Imports never overwrite edits made in the knowledge-base UI.
    const existing = await prisma.knowledgeDocument.findUnique({ where: { sourceKey: item.key } });
    if (existing) {
      console.log(`跳过：${item.title}${existing.sourceHash !== sourceHash ? '（源文件变化，请手动合并）' : ''}`);
      continue;
    }
    await prisma.knowledgeDocument.upsert({
      where: { sourceKey: item.key },
      update: {},
      create: {
        sourceKey: item.key, source: item.file, sourceHash, content,
        title: item.title, category: item.category, tags: item.tags, evidence: item.evidence,
      },
    });
    console.log(`导入：${item.title}`);
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
