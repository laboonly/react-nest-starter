import { strict as assert } from 'node:assert';
import { EventEmitter } from 'node:events';
import { chatSchema } from './chat.schema';
import { ChatService, ModelMessage } from './chat.service';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import type { Response } from 'express';
import { ChatRetrievalService } from './knowledge/chat-retrieval.service';
import { ProjectCodeTools } from './project-code-tools';

async function main() {
  const image = { name: 'test.png', dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=' };
  assert.equal(chatSchema.safeParse({ message: '', images: [image] }).success, true);
  assert.equal(chatSchema.safeParse({ message: '' }).success, false);
  assert.equal(chatSchema.safeParse({ message: '继续', history: [{ role: 'assistant', content: 'a'.repeat(40000) }] }).success, true);
  assert.equal(chatSchema.safeParse({ message: '继续', history: [{ role: 'assistant', content: 'a'.repeat(200001) }] }).success, false);
  for (const dataUrl of ['https://example.com/photo.png', 'data:image/svg+xml;base64,PHN2Zz4=', 'data:image/png;base64,aGVsbG8=']) {
    assert.equal(chatSchema.safeParse({ message: 'test', images: [{ ...image, dataUrl }] }).success, false);
  }
  assert.equal(chatSchema.safeParse({ message: 'test', images: [image, image, image] }).success, false);
  assert.equal(chatSchema.safeParse({ message: 'test', images: [image], history: [
    { role: 'user', content: 'old', images: [image, image] },
    { role: 'user', content: 'old', images: [image, image] },
  ] }).success, false);
  let vision = false;
  let captured: ModelMessage[] = [];
  let capturedTools: ProjectCodeTools | undefined;
  const service = {
    configuration(value: boolean) { vision = value; return {}; },
    async *stream(_config: unknown, messages: ModelMessage[], _signal: AbortSignal, tools?: ProjectCodeTools) {
      captured = messages; capturedTools = tools; yield '识别结果';
    },
  } as unknown as ChatService;
  const retrieval = { async retrieve() { return { mode: 'keyword', sources: [] }; } } as unknown as ChatRetrievalService;
  const controller = new AppController(new AppService(), service, retrieval);
  const response = Object.assign(new EventEmitter(), {
    destroyed: false, status() {}, setHeader() {}, flushHeaders() {}, write() {}, end() {},
  }) as unknown as Response;
  await controller.chatStream(chatSchema.parse({ message: '', images: [image], knowledge: false }), response);
  assert.equal(vision, true);
  assert.ok(capturedTools instanceof ProjectCodeTools, '当前图片不能禁用代码工具');
  assert.deepEqual(captured[0].content, [
    { type: 'text', text: '请描述这些图片。' },
    { type: 'image_url', image_url: { url: image.dataUrl } },
  ]);
  await controller.chatStream(chatSchema.parse({ message: '再解释一下', knowledge: false, history: [{ role: 'user', content: '看图', images: [image] }] }), response);
  assert.equal(vision, true);
  assert.ok(capturedTools instanceof ProjectCodeTools, '历史图片不能禁用代码工具');
  await controller.chatStream(chatSchema.parse({ message: '你能看到我项目中的简历代码吗', history: [
    { role: 'user', content: '提取图片文字', images: [image] },
    { role: 'assistant', content: '旧回答：无法读取代码' },
  ], codeTools: false, knowledge: false }), response);
  assert.equal(capturedTools, undefined, '显式关闭工具仍应生效');
  await controller.chatStream(chatSchema.parse({ message: '你好', knowledge: false }), response);
  assert.equal(vision, false);
  assert.equal(captured[0].content, '你好');
  console.log('Vision validation/routing/payload tests passed');
}
void main();
