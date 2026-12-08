import { strict as assert } from 'node:assert';
import { mkdtemp, mkdir, writeFile, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ProjectCodeTools } from './project-code-tools';
import { ChatService } from './chat.service';

async function main() {
  const root = await mkdtemp(join(tmpdir(), 'code-tools-test-'));
  const original = globalThis.fetch;
  const signal = new AbortController().signal;
  const service = new ChatService();
  const tools = new ProjectCodeTools(root);
  const config = { url: 'http://localhost/chat/completions', model: 'test', key: undefined, maxTokens: 8192 };
  const execute = async (name: string, args: unknown) => tools.execute(name, JSON.stringify(args), signal) as Promise<any>;
  const stream = async () => {
    let text = '';
    for await (const token of service.stream(config, [{ role: 'user', content: '查实现' }], signal, tools)) text += token;
    return text;
  };
  function response(chunks: unknown[], reason: string) {
    const data = [...chunks.map(delta => ({ choices: [{ delta }] })),
      { choices: [{ delta: {}, finish_reason: reason }] }].map(chunk => `data: ${JSON.stringify(chunk)}\r\n\r\n`).join('') + 'data: [DONE]\r\n\r\n';
    const bytes = new TextEncoder().encode(data);
    return new Response(new ReadableStream({
      start(controller) { for (let i = 0; i < bytes.length; i += 7) controller.enqueue(bytes.slice(i, i + 7)); controller.close(); },
    }), { headers: { 'Content-Type': 'text/event-stream' } });
  }
  try {
    await mkdir(join(root, 'apps/src'), { recursive: true });
    await mkdir(join(root, 'apps/node_modules'), { recursive: true });
    await writeFile(join(root, 'apps/src/example.ts'), 'export const answer = 42;\n// 中文注释\n' + 'const row = 1;\n'.repeat(130));
    await writeFile(join(root, 'apps/src/.env'), 'HIDDEN=do-not-read');
    await writeFile(join(root, 'apps/node_modules/dependency.ts'), 'not-source');
    await writeFile(join(root, 'apps/src/huge.ts'), 'x'.repeat(300000));
    await writeFile(join(root, 'apps/src/config.ts'), `const apiKey = "${'sk-' + 'x'.repeat(32)}";`);
    await symlink(join(root, 'apps/src/example.ts'), join(root, 'apps/src/link.ts'));
    await symlink(tmpdir(), join(root, 'apps/outside'));
    const listed = await execute('list_project_files', {});
    assert.deepEqual(listed.files, ['apps/src/config.ts', 'apps/src/example.ts']);
    assert.deepEqual((await execute('list_project_files', { path: './apps/src/' })).files, listed.files);
    assert.deepEqual((await execute('list_project_files', { path: '.' })).files, listed.files);
    assert.equal((await execute('read_project_file', { path: 'apps/src/example.ts', startLine: 2, endLine: 2 })).lines[0].text, '// 中文注释');
    assert.equal((await execute('search_project_code', { query: 'answer' })).matches[0].line, 1);
    for (const path of ['../outside.ts', '/etc/passwd', 'apps/src/.env', 'apps/src/link.ts', 'apps/outside/test.ts', 'apps/node_modules/dependency.ts', 'apps/src/huge.ts']) {
      assert.ok((await execute('read_project_file', { path })).error, path);
    }
    assert.ok((await execute('read_project_file', { path: 'apps/src/example.ts', endLine: 121 })).error);
    assert.ok((await execute('read_project_file', { path: 'apps/src/example.ts', startLine: 999 })).error);
    assert.match((await execute('read_project_file', { path: 'apps/src/config.ts' })).lines[0].text, /REDACTED/);
    assert.ok((await execute('run_shell', {})).error);
    assert.ok((await tools.execute('read_project_file', '{', signal) as any).error);
    const aborted = new AbortController(); aborted.abort();
    await assert.rejects(tools.execute('list_project_files', '{}', aborted.signal));
    let requests = 0;
    globalThis.fetch = async (_url, init) => {
      const body = JSON.parse(init?.body as string);
      requests++;
      assert.equal(body.tools.length, 3);
      if (requests === 1) return response([
        { tool_calls: [{ index: 0, id: 'call_1', function: { name: 'read_project_file', arguments: '{"path":"apps/src/' } }] },
        { tool_calls: [{ index: 0, function: { arguments: 'example.ts","startLine":1,"endLine":2}' } }] },
      ], 'tool_calls');
      const result = body.messages.at(-1);
      assert.equal(result.role, 'tool');
      assert.equal(result.tool_call_id, 'call_1');
      assert.match(result.content, /answer = 42/);
      return response([{ content: '答案是 42，见 apps/src/example.ts:1。' }], 'stop');
    };
    assert.match(await stream(), /答案是 42/);
    assert.equal(requests, 2);
    requests = 0;
    globalThis.fetch = async (_url, init) => {
      const body = JSON.parse(init?.body as string);
      requests++;
      if (requests === 5) assert.equal(body.tool_choice, 'none');
      return response([{ tool_calls: [{ index: 0, id: `call_${requests}`, function: { name: 'list_project_files', arguments: '{}' } }] }], 'tool_calls');
    };
    await assert.rejects(stream, /上限/);
    assert.equal(requests, 5);
    globalThis.fetch = async () => response([{ tool_calls: [{ index: 8 }] }], 'tool_calls');
    await assert.rejects(stream, /数量超出限制/);
    console.log('Code tools passed: scope, symlinks, secrets, size/line limits, literal search, cancellation, fragmented calls, tool result round-trip and loop limit.');
  } finally {
    globalThis.fetch = original;
    await rm(root, { recursive: true, force: true });
  }
}
void main().catch(error => { console.error(error); process.exitCode = 1; });
