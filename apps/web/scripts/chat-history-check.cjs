const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const apiDir = path.resolve(__dirname, '../../api');
require(path.join(apiDir, 'node_modules/dotenv')).config({ path: path.join(apiDir, '.env') });
const { PrismaClient } = require(path.join(apiDir, 'node_modules/@prisma/client'));

(async () => {
  const prisma = new PrismaClient();
  const ids = [];
  let browser;
  try {
    browser = await chromium.launch({ headless: true, channel: 'chrome' });
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const id = crypto.randomUUID();
    ids.push(id);
    const created = await fetch('http://localhost:3000/api/chat/sessions', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, title: '持久化自动测试专用' }),
    });
    assert.equal(created.ok, true);
    let calls = 0;
    let mode = 'success';
    await page.route('**/api/chat/stream', async route => {
      calls++;
      if (mode === 'slow') await new Promise(resolve => setTimeout(resolve, 5000));
      await route.fulfill({ contentType: 'text/event-stream', body: 'data: {"type":"sources","mode":"hybrid","sources":[{"id":"test:0","title":"项目说明","heading":"技术栈","version":"test-v1","url":"/project","evidence":"测试资料","excerpt":"NestJS + React"}]}\n\ndata: {"type":"token","content":"数据库恢复测试回答"}\n\ndata: [DONE]\n\n' }).catch(() => {});
    });
    page.on('dialog', dialog => dialog.accept());
    await page.goto(`http://127.0.0.1:5173/chat?session=${id}`);
    await page.getByText('已从数据库恢复 · 知识库已开启').waitFor();
    const input = page.getByRole('textbox', { name: '消息', exact: true });
    const png = await page.evaluate(() => {
      const canvas = document.createElement('canvas'); canvas.width = 80; canvas.height = 80;
      canvas.getContext('2d').fillRect(0, 0, 80, 80);
      return canvas.toDataURL().split(',')[1];
    });
    await page.getByLabel('选择图片', { exact: true }).setInputFiles({
      name: 'test.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64'),
    });
    await page.getByRole('button', { name: '移除图片 1', exact: true }).waitFor();
    await input.fill('持久化测试问题');
    await input.press('Enter');
    await page.getByRole('button', { name: '重新生成', exact: true }).waitFor();
    const saved = await prisma.chatSession.findUnique({ where: { id }, include: { messages: true } });
    assert.equal(saved.messages.length, 2);
    assert.equal(saved.messages.find(row => row.ordinal === 0).payload.images.length, 1);
    assert.equal(saved.messages.find(row => row.ordinal === 1).payload.retrieval.sources[0].excerpt, 'NestJS + React');
    assert.equal(saved.messages.find(row => row.ordinal === 1).payload.retrieval.mode, 'hybrid');
    await page.reload();
    await page.getByText('数据库恢复测试回答', { exact: true }).waitFor();
    assert.equal(await page.locator('.ai-message img').count(), 1);
    await page.getByText('检索来源 · 1 个片段', { exact: true }).click();
    await page.getByText('NestJS + React', { exact: true }).waitFor();
    await page.getByText('BGE 向量 + 关键词', { exact: true }).waitFor();
    assert.equal(calls, 1);
    const conflict = await fetch(`http://localhost:3000/api/chat/sessions/${id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ version: 0, from: 0, messages: saved.messages.sort((a, b) => a.ordinal - b.ordinal).map(row => row.payload) }),
    });
    assert.equal(conflict.status, 409);
    mode = 'slow';
    await input.fill('生成时刷新');
    await input.press('Enter');
    await page.getByText('生成中 · 已保存进度 · 知识库已开启').waitFor();
    await page.reload();
    await page.getByText('已停止，未生成回答', { exact: true }).waitFor();
    assert.equal(await page.locator('.ai-message').count(), 4);
    await page.getByRole('button', { name: '新对话', exact: true }).click();
    await page.getByRole('button', { name: '清空并开始', exact: true }).click();
    assert.equal(await page.locator('.ai-message').count(), 0);
    await page.getByRole('combobox', { name: '历史会话', exact: true }).selectOption(id);
    await page.getByText('数据库恢复测试回答', { exact: true }).waitFor();
    assert.equal(await page.locator('.ai-message').count(), 4);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForFunction(() => document.querySelector('.ai-composer').getBoundingClientRect().bottom <= innerHeight);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.screenshot({ path: '/tmp/chat-history-mobile.png' });
    await page.route(`**/api/chat/sessions/${id}`, async route => {
      if (route.request().method() === 'PUT') return route.fulfill({ status: 503, json: { message: '测试保存失败' } });
      return route.continue();
    });
    const before = calls;
    await input.fill('保存失败不能调用模型');
    await input.press('Enter');
    await page.getByRole('button', { name: '重试保存', exact: true }).waitFor();
    assert.equal(calls, before);
    await page.unroute(`**/api/chat/sessions/${id}`);
    await page.getByRole('button', { name: '重试保存', exact: true }).click();
    await page.getByText('已保存到数据库 · 知识库已开启').waitFor();
    await page.reload();
    await page.getByText('保存失败不能调用模型', { exact: true }).waitFor();
    assert.equal(calls, before);
    console.log('Real MySQL checks passed: messages/images restored, refresh during generation, session switching, conflict rejection, save failure prevents model call, mobile layout.');
  } finally {
    await browser?.close();
    await prisma.chatSession.deleteMany({ where: { id: { in: ids } } });
    await prisma.$disconnect();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
