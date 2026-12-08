export type Retrieval = { mode: 'keyword' | 'hybrid'; notice?: string; sources: Array<{
  id: string; title: string; heading: string; version: string; url: string; evidence: string; excerpt: string;
}> };
export async function readChatStream(response: Response, onToken: (text: string) => void, onEvent: (text: string) => void,
  onSources?: (retrieval: Retrieval) => void) {
  if (!response.body || !response.headers.get('content-type')?.includes('text/event-stream')) throw new Error('服务器未返回有效的聊天流');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) throw new Error('响应流意外中断，请重试');
      buffer += decoder.decode(value, { stream: true });
      let boundary: RegExpExecArray | null;
      while ((boundary = /\r?\n\r?\n/.exec(buffer))) {
        const event = buffer.slice(0, boundary.index);
        buffer = buffer.slice(boundary.index + boundary[0].length);
        const data = event.split(/\r?\n/).filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n');
        if (!data) continue;
        onEvent(data);
        if (data === '[DONE]') return;
        const item: unknown = JSON.parse(data);
        if (!item || typeof item !== 'object' || !('type' in item)) throw new Error('聊天事件格式异常');
        if (item.type === 'error') throw new Error('message' in item && typeof item.message === 'string' ? item.message : '生成失败，请重试');
        if (item.type === 'sources') {
          if (!('mode' in item) || (item.mode !== 'keyword' && item.mode !== 'hybrid') ||
            ('notice' in item && typeof item.notice !== 'string') || !('sources' in item) || !Array.isArray(item.sources) ||
            item.sources.length > 6 || item.sources.some(source => !source || typeof source !== 'object' ||
              ['id', 'title', 'heading', 'version', 'url', 'evidence', 'excerpt'].some(key => typeof source[key] !== 'string') ||
              !/^\/(?:knowledge\?id=[a-zA-Z0-9%_-]+|project(?:#progress)?)$/.test(source.url))) throw new Error('知识库来源格式异常');
          onSources?.({ mode: item.mode, sources: item.sources, ...('notice' in item ? { notice: item.notice as string } : {}) });
        }
        if (item.type === 'token') {
          if (!('content' in item) || typeof item.content !== 'string') throw new Error('聊天内容格式异常');
          onToken(item.content);
        }
      }
      if (buffer.length > 1024 * 1024) throw new Error('聊天事件过大');
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
