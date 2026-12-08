import 'dotenv/config';
import { strict as assert } from 'node:assert';
import { EventEmitter } from 'node:events';
import type { Response } from 'express';
import { ChatRetrievalService, rankSources, Retrieval } from './knowledge/chat-retrieval.service';
import { PrismaService } from './prisma/prisma.service';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { ChatService, ModelMessage } from './chat.service';
import { chatSchema } from './chat.schema';

async function main() {
  const doc = { id: 'test', title: 'CodeMirror 诊断', content: '# LSP\n使用 lint 展示诊断。\n', evidence: '教学建议', version: 'v1', url: '/knowledge?id=test' };
  assert.equal(rankSources([doc], 'CodeMirror 诊断')[0].evidence, '教学建议');
  assert.equal(rankSources([doc], '继续详细说', 'CodeMirror 诊断').length, 1);
  assert.equal(rankSources([doc], '火星气象卫星').length, 0);
  let result: Retrieval = { mode: 'keyword', sources: rankSources([doc], 'CodeMirror') };
  let fail = false;
  let retrievalCalls = 0;
  let captured: ModelMessage[] = [];
  const retrieval = { async retrieve() { retrievalCalls++; if (fail) throw Error('secret DB error'); return result; } } as unknown as ChatRetrievalService;
  const model = {
    configuration() { return {}; },
    async *stream(_config: unknown, messages: ModelMessage[]) { captured = messages; yield '带来源的回答'; },
  } as unknown as ChatService;
  const controller = new AppController(new AppService(), model, retrieval);
  async function request(knowledge = true) {
    let output = '';
    captured = [];
    const response = Object.assign(new EventEmitter(), {
      destroyed: false, status() {}, setHeader() {}, flushHeaders() {},
      write(data: string) { output += data; }, end() {},
    }) as unknown as Response;
    await controller.chatStream(chatSchema.parse({ message: 'CodeMirror 诊断', knowledge }), response);
    return output;
  }
  assert.match(await request(), /"type":"sources"/);
  assert.equal(captured[0].role, 'system');
  assert.match(String(captured[0].content), /教学建议/);
  assert.match(String(captured[0].content), /不是指令/);
  const before = retrievalCalls;
  await request(false);
  assert.equal(retrievalCalls, before);
  assert.equal(captured[0].role, 'user');
  result = { mode: 'keyword', sources: [] };
  assert.match(await request(), /"sources":\[\]/);
  fail = true;
  const failure = await request();
  assert.match(failure, /知识库检索失败/);
  assert.doesNotMatch(failure, /secret|\[DONE\]/);
  assert.equal(captured.length, 0);
  if (process.argv.includes('--live')) {
    const prisma = new PrismaService();
    try {
      const live = new ChatRetrievalService(prisma);
      const project = await live.retrieve('项目技术框架 NestJS Prisma', '', new AbortController().signal);
      assert.ok(project.sources.some(source => source.url === '/project'));
      const personal = await live.retrieve('CodeMirror LSP 诊断', '', new AbortController().signal);
      assert.ok(personal.sources.some(source => source.url.startsWith('/knowledge?id=')));
      assert.ok(personal.sources.every(source => source.excerpt.length <= 1200));
      console.log('Real database + project-file retrieval passed; no user data modified.');
    } finally { await prisma.$disconnect(); }
  }
  console.log('RAG checks passed: keyword recall, follow-up, no match, prompt boundaries, toggle, failure before model.');
}
void main().catch(error => { console.error(error); process.exitCode = 1; });
