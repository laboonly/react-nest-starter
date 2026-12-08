const { chromium } = require('playwright');
const assert = require('node:assert/strict');

// Calls the configured provider through the local API; does not save a chat session.
(async () => {
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  let dataUrl;
  try {
    const page = await browser.newPage();
    dataUrl = await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = 200; canvas.height = 100;
      const context = canvas.getContext('2d');
      context.fillStyle = 'white'; context.fillRect(0, 0, 200, 100);
      context.fillStyle = 'green'; context.fillRect(20, 20, 60, 60);
      return canvas.toDataURL('image/png');
    });
  } finally {
    await browser.close();
  }
  const response = await fetch('http://127.0.0.1:3000/api/chat/stream', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: '你能看到我项目中的简历代码吗？请核实后只回答文件路径和行号，不要输出简历个人信息。',
      knowledge: true,
      history: [
        { role: 'user', content: '帮我看看图片', images: [{ name: 'fixture.png', dataUrl }] },
        { role: 'assistant', content: '图片上有绿色方块。此前我无法直接读取源代码，只能看到知识库资料。' },
      ],
    }),
    signal: AbortSignal.timeout(120000),
  });
  const events = (await response.text()).split(/\r?\n\r?\n/)
    .filter(event => event.startsWith('data: ')).map(event => event.slice(6));
  const parsed = events.filter(event => event !== '[DONE]').map(event => JSON.parse(event));
  const tools = parsed.filter(event => event.type === 'tool');
  const errors = parsed.filter(event => event.type === 'error');
  const answer = parsed.filter(event => event.type === 'token').map(event => event.content).join('');
  console.log(JSON.stringify({ status: response.status, tools, errors,
    hasSourceReference: /apps\/web\/src\/.*(?:\.tsx|\.ts)/.test(answer), done: events.includes('[DONE]') }, null, 2));
  assert.equal(response.status, 200);
  assert.deepEqual(errors, []);
  assert.ok(tools.some(event => event.name === 'read_project_file' && event.status === 'complete'));
  assert.match(answer, /apps\/web\/src\/.*(?:\.tsx|\.ts)/);
  assert.ok(events.includes('[DONE]'));
})().catch(error => { console.error(error.message); process.exitCode = 1; });
