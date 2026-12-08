import { useEffect, useLayoutEffect, useRef, useState, memo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { ArrowDown, ArrowUp, Check, Code2, Copy, Download, MessageSquare, Plus, RotateCcw, Square, ImagePlus, X } from 'lucide-react';
import { ChatImage, prepareImage } from './images';
import { readChatStream, type Retrieval } from './stream';
import './chat.css';

type Message = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  status: 'streaming' | 'complete' | 'stopped' | 'error';
  error?: string;
  images?: ChatImage[];
  knowledge?: boolean;
  retrieval?: Retrieval;
};
const Markdown = memo(({ content }: { content: string }) => (
  <ReactMarkdown remarkPlugins={[remarkGfm]} components={{
    a: ({ children, ...props }) => <a {...props} target="_blank" rel="noopener noreferrer">{children}</a>,
    table: ({ children }) => <div className="ai-table"><table>{children}</table></div>,
    img: ({ alt }) => <span>[图片：{alt || '未加载'}]</span>,
  }}>{content}</ReactMarkdown>
));

async function historyRequest(path: string, method = 'GET', body?: unknown) {
  const response = await fetch(`/api/chat/sessions${path}`, {
    method, headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(15000),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(typeof data?.message === 'string' ? data.message : '聊天记录保存或读取失败');
  return data;
}

export default function ChatPanel({ initialSessionId, active, onBusyChange }: {
  initialSessionId?: string; active: boolean; onBusyChange: (busy: boolean) => void;
}) {
  function rememberSession(id?: string) {
    try {
      if (id) sessionStorage.setItem('assistant-session', id);
      else sessionStorage.removeItem('assistant-session');
    } catch { /* Session metadata is optional; messages remain in MySQL. */ }
  }
  const sessionRef = useRef<{ id: string; version: number } | null>(null);
  const [sessions, setSessions] = useState<Array<{ id: string; title: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [saveStatus, setSaveStatus] = useState('正在读取会话');
  const pendingSave = useRef<{ from: number; messages: [Message, Message] } | null>(null);
  const [input, setInput] = useState('');
  const [knowledge, setKnowledge] = useState(true);
  const [images, setImages] = useState<ChatImage[]>([]);
  const [preparing, setPreparing] = useState(false);
  const preparingRef = useRef(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false);
  const [debug, setDebug] = useState(false);
  const [events, setEvents] = useState<string[]>([]);
  const [notice, setNotice] = useState('');
  const [copied, setCopied] = useState('');
  const [away, setAway] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const followRef = useRef(true);
  const mounted = useRef(true);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => { onBusyChange(busy); }, [busy, onBusyChange]);
  useEffect(() => {
    if (!active) return;
    const frame = requestAnimationFrame(() => {
      inputRef.current?.focus();
      const el = inputRef.current;
      if (el) { el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight, 180)}px`; }
    });
    return () => cancelAnimationFrame(frame);
  }, [active]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      abortRef.current?.abort();
      clearTimeout(copyTimer.current);
    };
  }, []);
  async function loadSession(id: string) {
    setLoading(true);
    setLoadError('');
    try {
      const session = await historyRequest(`/${encodeURIComponent(id)}`);
      if (!mounted.current) return;
      sessionRef.current = { id: session.id, version: session.version };
      setMessages(session.messages.map((item: Message) => item.status === 'streaming'
        ? { ...item, status: 'stopped', error: undefined } : item));
      rememberSession(id);
      setSaveStatus('已从数据库恢复');
      setSaveError('');
      pendingSave.current = null;
      setEvents([]);
    } catch (error) {
      if (mounted.current) setLoadError(error instanceof Error ? error.message : '读取失败');
    } finally { if (mounted.current) setLoading(false); }
  }
  useEffect(() => {
    let cancelled = false;
    void historyRequest('').then(list => {
      if (cancelled) return;
      setSessions(list);
      let remembered: string | null = null;
      try { remembered = sessionStorage.getItem('assistant-session'); } catch { /* Optional metadata. */ }
      const id = initialSessionId ?? (list.some((item: { id: string }) => item.id === remembered) ? remembered : null) ?? list[0]?.id;
      if (id) void loadSession(id);
      else { setLoading(false); setSaveStatus('新会话'); }
    }).catch(error => {
      if (!cancelled) { setLoadError(error.message); setLoading(false); }
    });
    return () => { cancelled = true; };
  }, []);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (busy || saveError || input.trim() || images.length || preparing) event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [busy, saveError, input, images.length, preparing]);
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (el) {
      el.style.height = 'auto';
      el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
    }
  }, [input]);
  useLayoutEffect(() => {
    if (followRef.current && scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages]);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      if (followRef.current) el.scrollTop = el.scrollHeight;
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (confirmClear) dialogRef.current?.showModal();
    else dialogRef.current?.close();
  }, [confirmClear]);
  function dismissDialog() {
    setConfirmClear(false);
  }

  function bottom() {
    followRef.current = true;
    setAway(false);
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }
  async function addImages(files: File[]) {
    if (preparingRef.current) return;
    if (images.length + files.length > 2) { setNotice('每条消息最多添加两张图片'); return; }
    preparingRef.current = true;
    setPreparing(true);
    setNotice('');
    try {
      const prepared: ChatImage[] = [];
      for (const file of files) prepared.push(await prepareImage(file));
      if (mounted.current) setImages(current => [...current, ...prepared]);
    } catch (error) {
      if (mounted.current) setNotice(error instanceof Error ? error.message : '图片处理失败');
    } finally {
      preparingRef.current = false;
      if (mounted.current) {
        setPreparing(false);
        inputRef.current?.focus();
      }
    }
  }
  function submitMessage() {
    if (loading) { setNotice('正在读取聊天记录，请稍后发送'); return; }
    if (loadError) { setNotice('聊天记录读取失败，请先重新加载'); return; }
    if (saveError) { setNotice('上一条记录未保存，请先点击“重试保存”'); return; }
    if (abortRef.current || busy) { setNotice('正在生成或保存上一条回复，请稍后发送'); return; }
    if (preparingRef.current) { setNotice('图片正在处理，请稍后发送'); return; }
    if (!input.trim() && !images.length) return;
    const question = input.trim();
    setInput('');
    setImages([]);
    void run(question, messages, undefined, images);
    inputRef.current?.focus();
  }
  async function run(question: string, base: Message[], user?: Message, attachments: ChatImage[] = []) {
    // Guard synchronously so rapid submissions cannot start duplicate paid requests.
    if (loading || loadError || saveError || abortRef.current || (!question.trim() && !attachments.length && !user?.images?.length)) return;
    const controller = new AbortController();
    abortRef.current = controller;
    const assistantId = crypto.randomUUID();
    const userMessage: Message = user ?? { id: crypto.randomUUID(), role: 'user', content: question, images: attachments, status: 'complete', knowledge };
    setMessages([...base, userMessage, { id: assistantId, role: 'assistant', content: '', status: 'streaming' }]);
    setBusy(true);
    setEvents([]);
    setNotice('');
    followRef.current = true;
    setAway(false);
    let text = '';
    let saveQueue = Promise.resolve();
    let persistenceFailed = false;
    let lastSave = Date.now();
    let finalAssistant: Message = { id: assistantId, role: 'assistant', content: '', status: 'streaming' };
    const persist = (assistant: Message) => {
      const payload = { from: base.length, messages: [userMessage, assistant] as [Message, Message] };
      pendingSave.current = payload;
      saveQueue = saveQueue.then(async () => {
        if (persistenceFailed) return;
        if (mounted.current) setSaveStatus('正在保存');
        const session = sessionRef.current!;
        const saved = await historyRequest(`/${session.id}`, 'PUT', { ...payload, version: session.version });
        session.version = saved.version;
        if (pendingSave.current === payload) pendingSave.current = null;
        if (mounted.current) setSaveStatus(assistant.status === 'streaming' ? '生成中 · 已保存进度' : '已保存到数据库');
      }).catch(error => {
        persistenceFailed = true;
        if (mounted.current) { setSaveError(error.message); setSaveStatus('保存失败'); }
      });
      return saveQueue;
    };
    let frame = 0;
    const flush = () => {
      frame = 0;
      if (mounted.current) setMessages(current => current.map(item => item.id === assistantId ? { ...item, content: text } : item));
    };
    const timeout = setTimeout(() => controller.abort('timeout'), 130000);
    try {
      if (!sessionRef.current) {
        const id = crypto.randomUUID();
        const title = (question || attachments[0]?.name || '图片对话').slice(0, 100);
        const session = await historyRequest('', 'POST', { id, title });
        sessionRef.current = { id, version: session.version };
        if (mounted.current) {
          setSessions(current => [{ id, title }, ...current]);
          rememberSession(id);
        }
      }
      await persist(finalAssistant);
      if (persistenceFailed) throw new Error('问题未保存，已取消模型调用；请先重试保存');
      const includedAnswer = (index: number) => base[index]?.role === 'assistant' &&
        (base[index].status === 'complete' || (!!base[index].content &&
          (base[index].status === 'stopped' || base[index].error?.includes('finish_reason=length'))));
      const history = base.filter((item, index) => item.role === 'assistant'
        ? includedAnswer(index)
        : includedAnswer(index + 1))
        .slice(-20).map(({ role, content, images }) => ({ role, content, ...(images?.length ? { images } : {}) }));
      while (history.reduce((sum, item) => sum + (item.images?.length ?? 0), userMessage.images?.length ?? 0) > 4) history.splice(0, 2);
      const response = await fetch('/api/chat/stream', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: question, images: userMessage.images ?? [], history, knowledge: userMessage.knowledge ?? knowledge }), signal: controller.signal,
      });
      if (!response.ok) {
        const detail = await response.json().catch(() => null);
        throw new Error(typeof detail?.message === 'string' ? detail.message : `请求失败（${response.status}），请稍后重试`);
      }
      await readChatStream(response, token => {
        text += token;
        if (Date.now() - lastSave > 1000) {
          lastSave = Date.now();
          void persist({ ...finalAssistant, content: text });
        }
        if (!frame) frame = requestAnimationFrame(flush);
      }, data => setEvents(current => [...current, data.slice(0, 4000)].slice(-100)), retrieval => {
        finalAssistant = { ...finalAssistant, retrieval };
        if (mounted.current) setMessages(current => current.map(item => item.id === assistantId ? { ...item, retrieval } : item));
        void persist(finalAssistant);
      });
      if (!text.trim()) throw new Error('模型未返回正文，请重试');
      finalAssistant = { ...finalAssistant, content: text, status: 'complete' };
      cancelAnimationFrame(frame);
      if (mounted.current) setMessages(current => current.map(item => item.id === assistantId ? { ...item, content: text, status: 'complete' } : item));
    } catch (error) {
      cancelAnimationFrame(frame);
      const stopped = controller.signal.aborted && controller.signal.reason !== 'timeout';
      const reason = stopped ? undefined : controller.signal.reason === 'timeout'
        ? '请求超时，请重试' : error instanceof Error ? error.message : '连接失败，请重试';
      finalAssistant = { ...finalAssistant, content: text, status: stopped ? 'stopped' : 'error', ...(reason ? { error: reason } : {}) };
      if (mounted.current) setMessages(current => current.map(item => item.id === assistantId
        ? { ...item, content: text, status: stopped ? 'stopped' : 'error', error: reason } : item));
    } finally {
      clearTimeout(timeout);
      if (sessionRef.current) await persist(finalAssistant);
      else {
        pendingSave.current = { from: base.length, messages: [userMessage, finalAssistant] };
        if (mounted.current) { setSaveError('会话创建失败，请重试保存'); setSaveStatus('保存失败'); }
      }
      cancelAnimationFrame(frame);
      controller.abort();
      abortRef.current = null;
      if (mounted.current) {
        setBusy(false);
        if (document.activeElement === document.body) inputRef.current?.focus();
      }
    }
  }
  async function retrySave() {
    const payload = pendingSave.current;
    if (!payload || busy) return;
    setBusy(true);
    try {
      if (!sessionRef.current) {
        const id = crypto.randomUUID();
        const title = (payload.messages[0].content || '图片对话').slice(0, 100);
        const created = await historyRequest('', 'POST', { id, title });
        sessionRef.current = { id, version: created.version };
        setSessions(current => [{ id, title }, ...current]);
        rememberSession(id);
      }
      const session = sessionRef.current;
      const saved = await historyRequest(`/${session.id}`, 'PUT', { ...payload, version: session.version });
      session.version = saved.version;
      pendingSave.current = null;
      setSaveError('');
      setSaveStatus('已保存到数据库');
    } catch (error) { setSaveError(error instanceof Error ? error.message : '保存失败'); }
    finally { setBusy(false); }
  }
  function retry() {
    const user = messages[messages.length - 2];
    if (user?.role === 'user') void run(user.content, messages.slice(0, -2), user);
  }
  function continueAnswer() {
    if (busy || abortRef.current || loading || loadError || saveError) return;
    void run('请接着上一条尚未完成的回答继续，不要重复已经输出的内容。', messages);
  }
  async function copy(message: Message) {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(message.id);
      clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(''), 2000);
    } catch {
      setNotice('复制失败，请选中文字手动复制');
    }
  }
  function download() {
    const text = messages.map(item => `## ${item.role === 'user' ? '你' : 'AI'}\n\n${item.content}${(item.images ?? []).map(image => `\n\n![附件](${image.dataUrl})`).join('')}${item.status === 'error' ? `\n\n错误：${item.error}` : item.status === 'stopped' ? '\n\n[已停止]' : ''}`).join('\n\n');
    const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `AI对话-${new Date().toISOString().slice(0, 10)}.md`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <section className="ai-page" aria-label="助手对话">
      <header className="ai-header">
        <p className="ai-save-status">{saveStatus} · {knowledge ? '知识库已开启' : '知识库已关闭'}</p>
        <div className="ai-tools">
          <button type="button" title="查看流事件" aria-label="查看流事件" aria-pressed={debug} onClick={() => setDebug(!debug)}><Code2 size={18} /></button>
          <button type="button" title="导出对话" aria-label="导出对话" disabled={!messages.length || busy} onClick={download}><Download size={18} /></button>
          <button type="button" title="新对话" aria-label="新对话" disabled={loading || busy || preparing || !!saveError || (!messages.length && !input && !images.length)} onClick={() => setConfirmClear(true)}><Plus size={20} /></button>
        </div>
      </header>
      <select className="ai-history" aria-label="历史会话" value={sessionRef.current?.id ?? ''} disabled={loading || busy || preparing || !!saveError || !!input || !!images.length} onChange={event => void loadSession(event.target.value)}>
        <option value="" disabled>新会话</option>
        {sessions.map(session => <option key={session.id} value={session.id}>{session.title}</option>)}
      </select>
      {loadError && <p className="ai-notice" role="alert">{loadError} <button onClick={() => window.location.reload()}>重新加载</button></p>}
      {saveError && <p className="ai-notice" role="alert">记录未保存：{saveError} <button disabled={busy} onClick={() => void retrySave()}>重试保存</button></p>}
      <div className="ai-body">
        <div className="ai-scroll" ref={scrollRef} onScroll={() => {
          const el = scrollRef.current!;
          followRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
          setAway(!followRef.current);
        }}>
          {!messages.length && <div className="ai-empty"><MessageSquare size={40} /><h2>今天想聊些什么？</h2></div>}
          {messages.map((message, index) => (
            <article className={`ai-message ai-${message.role}`} key={message.id}>
              <div className="ai-author">{message.role === 'user' ? '你' : 'AI'}</div>
              <div className="ai-content">
                {!!message.images?.length && <div className="ai-images">{message.images.map((image, index) => <a key={index} href={image.dataUrl} download={image.name} title="下载图片"><img src={image.dataUrl} alt={image.name} /></a>)}</div>}
                {message.role === 'user' ? <p className="ai-user-text">{message.content}</p> : <Markdown content={message.content} />}
                {message.status === 'streaming' && <span className="ai-status" role="status">{message.content ? '正在回答…' : '正在思考…'}</span>}
                {message.status === 'stopped' && <span className="ai-status">已停止{!message.content && '，未生成回答'}</span>}
                {message.error && <p className="ai-error" role="alert">{message.error}</p>}
                {message.retrieval?.notice && <p className="ai-status" role="status">{message.retrieval.notice}</p>}
                {message.retrieval && <details className="ai-sources">
                  <summary>{message.retrieval.sources.length ? `检索来源 · ${message.retrieval.sources.length} 个片段` : '知识库未命中相关资料'}</summary>
                  <small>{message.retrieval.mode === 'hybrid' ? 'BGE 向量 + 关键词' : '关键词检索'}</small>
                  {message.retrieval.sources.map((source, i) => <div key={source.id}>
                    <a href={source.url} target="_blank" rel="noopener noreferrer">[{i + 1}] {source.title}</a>
                    <small>{source.heading} · {source.version}</small>
                    <p>{source.evidence}</p><pre>{source.excerpt}</pre>
                  </div>)}
                </details>}
                <div className="ai-actions">
                  {message.content && message.status !== 'streaming' && <button type="button" title={copied === message.id ? '已复制' : '复制消息'} aria-label={copied === message.id ? '已复制' : '复制消息'} onClick={() => void copy(message)}>{copied === message.id ? <Check size={16} /> : <Copy size={16} />}</button>}
                  {message.role === 'assistant' && index === messages.length - 1 && !busy && <button disabled={loading || !!loadError || !!saveError} type="button" onClick={retry}><RotateCcw size={15} />{message.status === 'complete' ? '重新生成' : '重试'}</button>}
                  {message.role === 'assistant' && index === messages.length - 1 && !busy && !!message.content && (message.error?.includes('finish_reason=length') || message.status === 'stopped') && <button disabled={loading || !!loadError || !!saveError} type="button" onClick={continueAnswer}><ArrowUp size={15} />继续回答</button>}
                </div>
              </div>
            </article>
          ))}
        </div>
        {away && <button className="ai-bottom" type="button" aria-label="回到最新消息" title="回到最新消息" onClick={bottom}><ArrowDown size={18} /></button>}
      </div>
      {debug && <aside className="ai-debug"><strong>流事件 · 最近 {events.length} 条</strong><pre>{events.join('\n') || '暂无事件'}</pre></aside>}
      {notice && <p className="ai-notice" role="status">{notice}</p>}
      <form className="ai-composer" onDragOver={event => { event.preventDefault(); }} onDrop={event => {
        event.preventDefault();
        if (event.dataTransfer.files.length) void addImages(Array.from(event.dataTransfer.files));
      }} onSubmit={event => {
        event.preventDefault();
        submitMessage();
      }}>
        <input ref={fileRef} hidden type="file" multiple accept="image/jpeg,image/png,image/webp" aria-label="选择图片" onChange={event => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = '';
          if (files.length) void addImages(files);
        }} />
        {!!images.length && <div className="ai-images">{images.map((image, index) => <div className="ai-attachment" key={index}><img src={image.dataUrl} alt={image.name} /><button type="button" aria-label={`移除图片 ${index + 1}`} title="移除图片" disabled={preparing} onClick={() => setImages(current => current.filter((_, i) => i !== index))}><X size={14} /></button></div>)}</div>}
        {preparing && <span role="status" className="ai-status">正在处理图片…</span>}
        <textarea ref={inputRef} aria-label="消息" value={input} onChange={event => setInput(event.target.value)}
          onPaste={event => {
            const files = Array.from(event.clipboardData.files);
            if (files.length) { event.preventDefault(); void addImages(files); }
          }}
          onKeyDown={event => {
            if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
            event.preventDefault();
            if (!event.repeat) submitMessage();
          }}
          placeholder="输入消息…" rows={1} maxLength={8000} />
        <div className="ai-compose-footer">
          <div className="ai-tools"><button type="button" aria-label="添加图片" title="添加图片" disabled={preparing || images.length >= 2} onClick={() => fileRef.current?.click()}><ImagePlus size={19} /></button><label className="ai-knowledge"><input type="checkbox" checked={knowledge} disabled={busy} onChange={event => setKnowledge(event.target.checked)} />知识库</label><span className="ai-count">{input.length} / 8000</span></div>
          {busy ? <button key="stop" className="ai-send ai-stop" type="button" aria-label="停止生成" title="停止生成" onClick={event => { event.preventDefault(); abortRef.current?.abort(); }}><Square size={17} /></button>
            : <button key="send" className="ai-send" type="submit" disabled={loading || !!loadError || !!saveError || preparing || (!input.trim() && !images.length)} aria-label="发送消息" title="发送消息"><ArrowUp size={20} /></button>}
        </div>
      </form>
      <dialog ref={dialogRef} className="ai-dialog" onCancel={dismissDialog}>
        <h2>开始新对话？</h2><p>已保存的消息可在历史会话中恢复。未发送的草稿会丢失。</p>
        <div><button autoFocus onClick={dismissDialog}>取消</button><button onClick={() => {
          setMessages([]); setInput(''); setImages([]); setEvents([]); setNotice(''); setConfirmClear(false);
          sessionRef.current = null; rememberSession(); setSaveStatus('新会话'); setLoadError('');
          requestAnimationFrame(() => inputRef.current?.focus());
        }}>清空并开始</button></div>
      </dialog>
    </section>
  );
}
