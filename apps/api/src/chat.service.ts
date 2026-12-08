import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { codeToolDefinitions, codeToolPrompt, ProjectCodeTools } from './project-code-tools';

type ToolCall = { id: string; type: 'function'; function: { name: string; arguments: string } };
export type ModelMessage = { role: 'system' | 'user' | 'assistant' | 'tool'; tool_call_id?: string; tool_calls?: ToolCall[]; content: string | Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }> };

@Injectable()
export class ChatService {
  configuration(vision = false) {
    const prefix = vision ? 'VISION' : 'CHAT';
    const CHAT_BASE_URL = process.env[`${prefix}_BASE_URL`];
    const CHAT_MODEL = process.env[`${prefix}_MODEL`];
    const CHAT_API_KEY = process.env[`${prefix}_API_KEY`];
    if (!CHAT_BASE_URL || !CHAT_MODEL) {
      throw new ServiceUnavailableException(vision ? '尚未配置视觉模型，请配置 VISION_BASE_URL、VISION_MODEL 和 VISION_API_KEY 后重试' : '请在 API 环境变量中配置 CHAT_BASE_URL、CHAT_MODEL 和 CHAT_API_KEY');
    }
    let url: URL;
    try {
      url = new URL(CHAT_BASE_URL);
      if (url.username || url.password || url.search || url.hash ||
        (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))) {
        throw new Error();
      }
    } catch {
      throw new ServiceUnavailableException(`${prefix}_BASE_URL 必须是 HTTPS 地址或本地 HTTP 地址，且不能携带凭据或查询参数`);
    }
    const maxTokens = Number(process.env[`${prefix}_MAX_TOKENS`] ?? 8192);
    if (!Number.isSafeInteger(maxTokens) || maxTokens < 1 || maxTokens > 65536) {
      throw new ServiceUnavailableException(`${prefix}_MAX_TOKENS 必须是 1 到 65536 的整数，并符合模型的输出限制`);
    }
    return { url: `${url.href.replace(/\/$/, '')}/chat/completions`, model: CHAT_MODEL, key: CHAT_API_KEY, maxTokens };
  }

  async *stream(config: ReturnType<ChatService['configuration']>, messages: ModelMessage[], signal: AbortSignal,
    tools?: ProjectCodeTools, onTool?: (name: string, status: 'running' | 'complete') => void, round = 0): AsyncGenerator<string> {
    signal.throwIfAborted();
    if (tools && round === 0) messages = [{ role: 'system', content: codeToolPrompt }, ...messages];
    const upstream = await fetch(config.url, {
      method: 'POST',
      redirect: 'error',
      headers: {
        'Content-Type': 'application/json',
        ...(config.key ? { Authorization: `Bearer ${config.key}` } : {}),
      },
      body: JSON.stringify({ model: config.model, messages, stream: true, max_tokens: config.maxTokens,
        ...(tools ? { tools: codeToolDefinitions, tool_choice: round < 4 ? 'auto' : 'none' } : {}) }),
      signal,
    });
    if (!upstream.ok || !upstream.body || !upstream.headers.get('content-type')?.includes('text/event-stream')) {
      await upstream.body?.cancel();
      throw new Error(`模型服务未返回有效流（HTTP ${upstream.status}），请检查配置、额度和服务状态`);
    }
    const reader = upstream.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let finished = false;
    let finishReason = '';
    let assistant = '';
    const calls: ToolCall[] = [];
    try {
      reading: while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let boundary: RegExpExecArray | null;
        while ((boundary = /\r?\n\r?\n/.exec(buffer))) {
          const event = buffer.slice(0, boundary.index);
          buffer = buffer.slice(boundary.index + boundary[0].length);
          const data = event.split(/\r?\n/).filter(line => line.startsWith('data:'))
            .map(line => line.slice(5).trimStart()).join('\n');
          if (!data) continue;
          if (data === '[DONE]') {
            if (!finished) throw new Error('模型响应缺少完成状态');
            break reading;
          }
          const chunk = JSON.parse(data);
          if (chunk.error) throw new Error('模型服务返回错误，请检查服务状态');
          const choice = chunk.choices?.[0];
          const content = choice?.delta?.content;
          if (typeof content === 'string' && content) { assistant += content; yield content; }
          for (const delta of choice?.delta?.tool_calls ?? []) {
            if (!tools) throw new Error('模型请求调用工具，但当前聊天尚未启用工具执行');
            if (!Number.isInteger(delta.index) || delta.index < 0 || delta.index >= 3) throw new Error('模型工具调用数量超出限制');
            const call = calls[delta.index] ??= { id: '', type: 'function', function: { name: '', arguments: '' } };
            if (typeof delta.id === 'string') call.id += delta.id;
            if (typeof delta.function?.name === 'string') call.function.name += delta.function.name;
            if (typeof delta.function?.arguments === 'string') call.function.arguments += delta.function.arguments;
            if (call.id.length > 200 || call.function.name.length > 100 || call.function.arguments.length > 4096) throw new Error('模型工具参数超出限制');
          }
          if (choice?.finish_reason) {
            if (choice.finish_reason === 'length') throw new Error('输出额度已用尽，回答被截断（finish_reason=length）。可点击“继续回答”，或提高模型输出上限后重试');
            if (choice.finish_reason === 'content_filter') throw new Error('模型供应商过滤了本次内容（finish_reason=content_filter），请调整问题后重试');
            if (choice.finish_reason === 'tool_calls' && !tools || choice.finish_reason === 'function_call') throw new Error('模型请求调用工具，但当前聊天尚未启用工具执行');
            if (!['stop', 'tool_calls'].includes(choice.finish_reason)) throw new Error('模型返回了未支持的结束状态，请检查模型兼容性');
            finishReason = choice.finish_reason;
            finished = true;
          }
        }
        if (buffer.length > 1024 * 1024) throw new Error('模型响应事件过大');
      }
      if (!finished || buffer.trim()) throw new Error('模型响应中断，请重试');
    } finally {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
    if (finishReason === 'tool_calls') {
      if (!tools || round >= 4) throw new Error('模型工具调用已达到上限，请缩小问题范围后重试');
      if (!calls.length || Array.from(calls).some(call => !call?.id || !call.function.name) ||
        new Set(calls.map(call => call.id)).size !== calls.length) throw new Error('模型工具调用格式异常');
      const next: ModelMessage[] = [...messages, { role: 'assistant', content: assistant, tool_calls: calls }];
      for (const call of calls) {
        signal.throwIfAborted();
        onTool?.(call.function.name, 'running');
        const result = await tools.execute(call.function.name, call.function.arguments, signal);
        next.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(result) });
        onTool?.(call.function.name, 'complete');
      }
      if (assistant) yield '\n\n';
      yield* this.stream(config, next, signal, tools, onTool, round + 1);
    } else if (calls.length) {
      throw new Error('模型工具调用缺少正确完成状态');
    }
  }
}
