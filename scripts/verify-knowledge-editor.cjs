const { chromium, expect } = require('@playwright/test');
const { createRequire } = require('node:module');
const path = require('node:path');
const apiRequire = createRequire(path.resolve(__dirname, '../apps/api/package.json'));
apiRequire('dotenv').config({ path: path.resolve(__dirname, '../apps/api/.env'), quiet: true });
const { PrismaClient } = apiRequire('@prisma/client');
const prisma = new PrismaClient();
const base = process.env.EDITOR_TEST_URL || 'http://127.0.0.1:5173';
const ids = new Set();
const prefix = '__editor_browser__' + Date.now();
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function main() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    context.on('response', async response => {
      if (response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/knowledge' && response.ok()) {
        const doc = await response.json().catch(() => null); if (doc?.id) ids.add(doc.id);
      }
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    // Exercise imported notes through ordinary clicks and typing, without changing originals.
    const originals = (await prisma.knowledgeDocument.findMany())
      .filter(document => !document.title.startsWith('__'));
    for (const original of originals) {
      const response = await page.request.post(base + '/api/knowledge', { data: {
        title: prefix + '-' + original.title, content: original.content,
        category: original.category, tags: original.tags, evidence: '真实文档的专用测试副本',
        ...(original.editorContent ? { editorContent: original.editorContent } : {}),
      } });
      expect(response.ok()).toBe(true);
      const copy = await response.json(); ids.add(copy.id);
      await page.goto(base + '/knowledge?id=' + copy.id);
      const editable = page.getByLabel('文档正文', { exact: true });
      await expect(editable).toHaveAttribute('contenteditable', 'true');
      await editable.locator('p').first().click();
      await page.keyboard.press('End');
      await page.keyboard.insertText('真实资料编辑回归');
      await expect(editable).toContainText('真实资料编辑回归');
      await expect.poll(async () => (await prisma.knowledgeDocument.findUniqueOrThrow({
        where: { id: copy.id },
      })).content).toContain('真实资料编辑回归');
      await expect(page.locator('.kb-save-status')).toHaveText('已保存');
      await page.reload();
      await expect(editable).toContainText('真实资料编辑回归');
      await expect(editable).toHaveAttribute('contenteditable', 'true');
      const unchanged = await prisma.knowledgeDocument.findUniqueOrThrow({ where: { id: original.id } });
      expect(unchanged.content).toBe(original.content);
      expect(unchanged.version).toBe(original.version);
    }
    console.log(`PASS: ${originals.length} existing-document copies accept click, typing, save and reload; originals unchanged`);
    await page.goto(base + '/knowledge?new=' + Date.now());
    await page.getByLabel('文档标题', { exact: true }).fill(prefix);
    const body = page.getByLabel('文档正文', { exact: true });
    await body.fill('第一段中文内容');
    await expect(page).toHaveURL(/id=/);
    const id = new URL(page.url()).searchParams.get('id'); ids.add(id);
    await expect(page.locator('.kb-save-status')).toHaveText('已保存');
    await expect.poll(async () => (await prisma.knowledgeDocument.findUniqueOrThrow({ where: { id } })).content).toContain('第一段中文内容');
    await page.reload();
    await expect(body).toContainText('第一段中文内容');
    await body.click(); await page.keyboard.press('ControlOrMeta+End'); await page.keyboard.press('Enter');
    await page.keyboard.type('/'); await expect(page.getByRole('listbox')).toBeVisible();
    await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
    await page.keyboard.insertText('章节标题');
    await expect(body.locator('h1')).toHaveText('章节标题');
    await page.keyboard.press('Enter'); await page.keyboard.insertText('标题下的正文');
    await page.getByLabel('插入内容', { exact: true }).selectOption({ label: '待办列表' });
    await page.keyboard.insertText('测试待办');
    await expect(body.locator('input[type=checkbox]')).toHaveCount(1);
    await page.keyboard.press('Enter'); await page.keyboard.press('Enter');
    await page.getByLabel('插入内容', { exact: true }).selectOption({ label: '表格' });
    await expect(body.locator('table')).toHaveCount(1);
    await page.keyboard.insertText('单元格');
    await page.getByRole('button', { name: '增加行', exact: true }).click();
    await expect(body.locator('tr')).toHaveCount(4);
    await page.getByRole('button', { name: '删除行', exact: true }).click();
    await expect(body.locator('tr')).toHaveCount(3);
    await page.getByRole('button', { name: '增加列', exact: true }).click();
    await expect(body.locator('tr').first().locator('th,td')).toHaveCount(4);
    await page.getByRole('button', { name: '删除列', exact: true }).click();
    await expect(body.locator('tr').first().locator('th,td')).toHaveCount(3);
    await expect(page.locator('.kb-save-status')).toHaveText('已保存', { timeout: 10000 });
    await page.screenshot({ path: '/tmp/knowledge-editor-desktop.png', fullPage: true });

    // A slow response must not erase text entered after its request snapshot.
    let delayed = false;
    await page.route('**/api/knowledge/' + id, async route => {
      if (route.request().method() === 'PATCH' && !delayed) {
        delayed = true; await sleep(1800);
      }
      await route.continue();
    });
    await body.click(); await page.keyboard.press('ControlOrMeta+End');
    await page.keyboard.insertText('慢请求之前');
    await expect.poll(() => delayed).toBe(true);
    await page.keyboard.insertText('慢请求之后');
    await expect.poll(async () => (await prisma.knowledgeDocument.findUniqueOrThrow({ where: { id } })).content, { timeout: 15000 }).toContain('慢请求之后');
    await page.unroute('**/api/knowledge/' + id);
    await expect(page.locator('.kb-save-status')).toHaveText('已保存');
    console.log('PASS: create, autosave, refresh, slash, headings, tasks, table, slow response');

    // Two independently loaded editors: the stale version must not overwrite.
    const other = await context.newPage();
    await other.goto(base + '/knowledge?id=' + id);
    await expect(other.getByLabel('文档正文', { exact: true })).toContainText('慢请求之后');
    await body.click(); await page.keyboard.press('ControlOrMeta+End'); await page.keyboard.insertText('主窗口保存');
    await expect(page.locator('.kb-save-status')).toHaveText('已保存');
    await other.getByLabel('文档正文', { exact: true }).click();
    await other.keyboard.press('ControlOrMeta+End'); await other.keyboard.insertText('冲突窗口草稿');
    await expect(other.getByRole('alert').filter({ hasText: '其他页面' })).toBeVisible();
    await expect(other.getByLabel('文档正文', { exact: true })).toContainText('冲突窗口草稿');
    await other.getByRole('button', { name: '查看服务器内容' }).click();
    await expect(other.locator('.kb-latest')).toContainText('主窗口保存');
    await other.close({ runBeforeUnload: false });
    console.log('PASS: version conflict preserves draft and exposes server version');
    // Clear the conflicting backup explicitly before testing independent offline recovery.
    await page.evaluate(async id => {
      const db = await new Promise((res, rej) => { const r = indexedDB.open('knowledge-drafts', 1); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
      await new Promise(res => { const tx = db.transaction('drafts', 'readwrite'); tx.objectStore('drafts').delete(id); tx.oncomplete = res; }); db.close();
    }, id);
    await page.route('**/api/knowledge/' + id, route => route.request().method() === 'PATCH' ? route.abort() : route.continue());
    await body.click(); await page.keyboard.press('ControlOrMeta+End'); await page.keyboard.insertText('离线草稿');
    await expect(page.locator('.kb-save-status')).toHaveText('保存失败');
    page.on('dialog', dialog => dialog.accept());
    await page.reload();
    await expect(page.getByRole('button', { name: '恢复草稿', exact: true })).toBeVisible();
    await page.getByRole('button', { name: '恢复草稿', exact: true }).click();
    await expect(body).toContainText('离线草稿');
    await page.unroute('**/api/knowledge/' + id);
    const retry = page.getByRole('button', { name: '重试保存' });
    if (await retry.isVisible()) await retry.click();
    await expect.poll(async () => (await prisma.knowledgeDocument.findUniqueOrThrow({ where: { id } })).content, { timeout: 15000 }).toContain('离线草稿');
    await expect(page.locator('.kb-save-status')).toHaveText('已保存');
    console.log('PASS: failed save, IndexedDB recovery, retry');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: '/tmp/knowledge-editor-mobile.png', fullPage: true });
    const width = await page.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth }));
    expect(width.scroll).toBeLessThanOrEqual(width.width);
    expect(errors).toEqual([]);
    console.log('PASS: mobile overflow and browser errors');

    const legacyResponse = await page.request.post(base + '/api/knowledge', { data: {
      title: prefix + '-legacy', content: '## 原有标题\n\n原有正文\n\n- 列表条目\n\n```typescript\nconst ok = true;\n```',
      category: '实战记录', tags: [], evidence: '专用测试文档',
    } });
    const legacy = await legacyResponse.json(); ids.add(legacy.id);
    const features = await context.newPage();
    features.on('pageerror', e => errors.push(e.message));
    await features.goto(base + '/knowledge?id=' + legacy.id);
    const featureBody = features.getByLabel('文档正文', { exact: true });
    await expect(featureBody.locator('h2')).toHaveText('原有标题');
    await expect(featureBody.locator('pre')).toContainText('const ok = true');
    await sleep(1500);
    expect((await prisma.knowledgeDocument.findUniqueOrThrow({ where: { id: legacy.id } })).version).toBe(1);
    await featureBody.locator('p').first().click();
    await featureBody.locator('p').first().evaluate(element => {
      const range = document.createRange(); range.selectNodeContents(element);
      const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(range);
      document.dispatchEvent(new Event('selectionchange'));
    });
    await features.getByRole('button', { name: '加粗', exact: true }).first().click();
    await expect(featureBody.locator('strong')).toContainText('原有正文');
    await features.getByRole('button', { name: '链接', exact: true }).first().click();
    await features.getByLabel('链接地址').fill('https://example.com');
    await features.getByRole('button', { name: '应用', exact: true }).click();
    await expect(featureBody.locator('a')).toHaveAttribute('href', 'https://example.com');
    await features.getByRole('button', { name: '撤销', exact: true }).click();
    await expect(featureBody.locator('a')).toHaveCount(0);
    await features.getByRole('button', { name: '重做', exact: true }).click();
    await expect(featureBody.locator('a')).toHaveCount(1);
    await featureBody.locator('pre').click();
    await features.getByLabel('代码语言').selectOption('javascript');
    await expect(featureBody.locator('pre code')).toHaveClass(/language-javascript/);
    await expect(featureBody.locator('.hljs-keyword')).toHaveCount(1);
    await features.locator('.kb-properties summary').click();
    await features.getByLabel('标签', { exact: true }).fill('测试，文档');
    await features.getByLabel('来源与核实情况').fill('验证来源');
    await expect(features.locator('.kb-save-status')).toHaveText('已保存');
    const persisted = await prisma.knowledgeDocument.findUniqueOrThrow({ where: { id: legacy.id } });
    expect(persisted.editorContent).toBeTruthy(); expect(persisted.tags).toEqual(['测试', '文档']);
    // Route changes flush pending content before unmounting the editor.
    await features.getByLabel('文档标题', { exact: true }).fill(prefix + '-navigation');
    await features.getByRole('link', { name: '项目说明', exact: true }).click();
    await expect(features).toHaveURL(/\/project/);
    expect((await prisma.knowledgeDocument.findUniqueOrThrow({ where: { id: legacy.id } })).title).toBe(prefix + '-navigation');
    await features.goto(base + '/knowledge?id=' + legacy.id);
    await expect(features.getByLabel('文档正文', { exact: true })).toContainText('原有正文');
    // A new blank document must not create a row or inherit the last document.
    const count = await prisma.knowledgeDocument.count();
    await features.getByRole('button', { name: '新建文档', exact: true }).click();
    await expect(features.getByLabel('文档标题', { exact: true })).toHaveValue('');
    await expect(features.getByLabel('文档正文', { exact: true })).toHaveText('');
    await sleep(1500); expect(await prisma.knowledgeDocument.count()).toBe(count);
    // Simulate IME composition: no slash command or save while composing.
    const fresh = features.getByLabel('文档正文', { exact: true });
    await fresh.click();
    await fresh.dispatchEvent('compositionstart', { data: '' });
    await features.keyboard.insertText('中文输入');
    await sleep(1500);
    expect(await prisma.knowledgeDocument.count()).toBe(count);
    await fresh.dispatchEvent('compositionend', { data: '中文输入' });
    await expect(features).toHaveURL(/id=/);
    const composedId = new URL(features.url()).searchParams.get('id'); ids.add(composedId);
    await expect(features.locator('.kb-save-status')).toHaveText('已保存');
    // Continuous typing must trigger a save before the user becomes idle.
    const startVersion = (await prisma.knowledgeDocument.findUniqueOrThrow({ where: { id: composedId } })).version;
    let savedDuringTyping = false;
    for (let i = 0; i < 17; i++) {
      await features.keyboard.insertText('持续');
      await sleep(700);
      const row = await prisma.knowledgeDocument.findUniqueOrThrow({ where: { id: composedId } });
      if (row.version > startVersion) savedDuringTyping = true;
    }
    expect(savedDuringTyping).toBe(true);
    await expect(features.locator('.kb-save-status')).toHaveText('已保存');
    // Unsupported legacy formatting remains intact and cannot be edited accidentally.
    const protectedResponse = await page.request.post(base + '/api/knowledge', { data: {
      title: prefix + '-protected', content: '![原图](https://example.com/a.png)\n\n保留内容',
      category: '实战记录', tags: [], evidence: '专用测试文档',
    } });
    const protectedDoc = await protectedResponse.json(); ids.add(protectedDoc.id);
    await features.goto(base + '/knowledge?id=' + protectedDoc.id);
    await expect(features.locator('.kb-source')).toContainText('![原图]');
    await expect(features.getByLabel('文档标题', { exact: true })).toBeDisabled();
    await sleep(1200);
    expect((await prisma.knowledgeDocument.findUniqueOrThrow({ where: { id: protectedDoc.id } })).version).toBe(1);
    expect(errors).toEqual([]);
    console.log('PASS: legacy conversion, formatting, links, undo/redo, code language, metadata, navigation, empty drafts, IME, continuous save and unsupported-source protection');
  } finally { await browser.close(); }
}
main().finally(async () => {
  await prisma.knowledgeDocument.deleteMany({ where: { OR: [{ id: { in: [...ids] } }, { title: { startsWith: prefix } }] } });
  await prisma.$disconnect();
}).catch(e => { console.error(e); process.exitCode = 1; });
