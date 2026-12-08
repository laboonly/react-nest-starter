import { strict as assert } from 'node:assert';
import { ChatService } from './chat.service';

async function main() {
  const service = new ChatService();
  const original = globalThis.fetch;
  const config = { url: 'http://localhost/chat/completions', model: 'test', key: undefined, maxTokens: 8192 };
  const encoder = new TextEncoder();
  for (const prefix of ['CHAT', 'VISION']) {
    const values = { [`${prefix}_BASE_URL`]: 'https://example.com', [`${prefix}_MODEL`]: 'test', [`${prefix}_MAX_TOKENS`]: '' };
    const saved = Object.fromEntries(Object.keys(values).map(key => [key, process.env[key]]));
    try {
      Object.assign(process.env, values);
      delete process.env[`${prefix}_MAX_TOKENS`];
      assert.equal(service.configuration(prefix === 'VISION').maxTokens, 8192);
      process.env[`${prefix}_MAX_TOKENS`] = '4096';
      assert.equal(service.configuration(prefix === 'VISION').maxTokens, 4096);
      for (const invalid of ['0', '-1', '1.5', '65537', 'abc', '']) {
        process.env[`${prefix}_MAX_TOKENS`] = invalid;
        assert.throws(() => service.configuration(prefix === 'VISION'), /MAX_TOKENS/);
      }
    } finally {
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  }
  const collect = async () => {
    let text = '';
    for await (const token of service.stream(config, [{ role: 'user', content: 'hello' }], new AbortController().signal)) text += token;
    return text;
  };
  const mock = (data: string) => {
    globalThis.fetch = async (_url, options) => {
      assert.equal(JSON.parse(options?.body as string).stream, true);
      assert.equal(JSON.parse(options?.body as string).max_tokens, 8192);
      return new Response(new ReadableStream({
        start(controller) {
          // One byte per chunk exercises split UTF-8 and split CRLF boundaries.
          for (const byte of encoder.encode(data)) controller.enqueue(new Uint8Array([byte]));
          controller.close();
        },
      }), { headers: { 'Content-Type': 'text/event-stream' } });
    };
  };
  try {
    mock('data: {"choices":[{"delta":{"content":"你好"}}]}\r\n\r\ndata: {"choices":[{"delta":{},"finish_reason":"stop"}]}\r\n\r\ndata: [DONE]\r\n\r\n');
    assert.equal(await collect(), '你好');
    mock('data: {"choices":[{"delta":{"content":"partial"}}]}\n\n');
    await assert.rejects(collect, /中断/);
    mock('data: {"choices":[{"delta":{},"finish_reason":"length"}]}\n\n');
    await assert.rejects(collect, /截断/);
    mock('data: {"choices":[{"delta":{},"finish_reason":"content_filter"}]}\n\n');
    await assert.rejects(collect, /finish_reason=content_filter/);
    mock('data: {"choices":[{"delta":{},"finish_reason":"tool_calls"}]}\n\n');
    await assert.rejects(collect, /尚未启用工具/);
    mock('data: {"error":{"message":"secret upstream error"}}\n\n');
    await assert.rejects(collect, /模型服务返回错误/);
    globalThis.fetch = async () => new Response('secret', { status: 401 });
    await assert.rejects(collect, /HTTP 401/);
    console.log('Chat stream tests passed');
  } finally {
    globalThis.fetch = original;
  }
}
void main();
