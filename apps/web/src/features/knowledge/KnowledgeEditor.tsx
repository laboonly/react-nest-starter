import { useEffect, useRef, useState } from 'react';
import { useBlocker } from 'react-router-dom';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import { BubbleMenu } from '@tiptap/react/menus';
import { MarkdownManager } from '@tiptap/markdown';
import { Bold, Italic, Strikethrough, Code, Link, Undo2, Redo2, Download, Save, MoreHorizontal, ListTree } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { extensions } from './editor-extensions';
import { readDraft, writeDraft, removeRecoveredDraft, type Draft } from './drafts';
import { categories, downloadMarkdown, KnowledgeError, request, type KnowledgeDocument } from './api';
import './editor.css';

const markdown = new MarkdownManager({ extensions });
const empty = { type: 'doc', content: [{ type: 'paragraph' }] };
function convertLegacy(content: string) {
  const unsupportedTypes = new Set(['html', 'image']);
  function inspect(value: unknown) {
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value)) { value.forEach(inspect); return; }
    const token = value as Record<string, unknown>;
    if (unsupportedTypes.has(String(token.type)) || (token.type === 'heading' && Number(token.depth) > 3)
      || (token.type === 'table' && (token.align as unknown[]).some(Boolean))
      || (token.type === 'link' && !!token.title)) throw new Error('unsupported');
    Object.values(token).forEach(inspect);
  }
  inspect(markdown.instance.lexer(content));
  const parsed = markdown.parse(content);
  if (content.trim() && !markdown.serialize(parsed).trim()) throw new Error('unsupported');
  return parsed;
}
const commands = [
  { name: '正文', run: (e: Editor) => e.chain().focus().setParagraph().run() },
  ...([1, 2, 3] as const).map(level => ({ name: `标题 ${level}`, run: (e: Editor) => e.chain().focus().setHeading({ level }).run() })),
  { name: '无序列表', run: (e: Editor) => e.chain().focus().toggleBulletList().run() },
  { name: '有序列表', run: (e: Editor) => e.chain().focus().toggleOrderedList().run() },
  { name: '待办列表', run: (e: Editor) => e.chain().focus().toggleTaskList().run() },
  { name: '引用', run: (e: Editor) => e.chain().focus().toggleBlockquote().run() },
  { name: '代码块', run: (e: Editor) => e.chain().focus().toggleCodeBlock().run() },
  { name: '分割线', run: (e: Editor) => e.chain().focus().setHorizontalRule().run() },
  { name: '表格', run: (e: Editor) => e.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
];
interface Props { document: KnowledgeDocument | null; onSaved: (doc: KnowledgeDocument) => void }
export default function KnowledgeEditor({ document, onSaved }: Props) {
  const initial = useRef<Draft>({
    title: document?.title || '', category: document?.category || '技术知识',
    tags: document?.tags.join('，') || '', evidence: document?.evidence || '个人笔记；待补充实际验证与来源。',
    editorContent: document?.editorContent || empty, version: document?.version || 0,
    id: document?.id, updatedAt: Date.now(), clientRequestId: crypto.randomUUID(),
  });
  const [form, setForm] = useState(initial.current);
  const live = useRef(form);
  const [status, setStatus] = useState('已保存');
  const [error, setError] = useState('');
  const [backupError, setBackupError] = useState('');
  const [recovery, setRecovery] = useState<Draft>();
  const [unsupported, setUnsupported] = useState(false);
  const [ready, setReady] = useState(false);
  const [tick, setTick] = useState(0);
  const [slashIndex, setSlashIndex] = useState(0);
  const [slashDismissed, setSlashDismissed] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [href, setHref] = useState('');
  const [latest, setLatest] = useState<KnowledgeDocument>();
  const [outlineOpen, setOutlineOpen] = useState(false);
  const dirty = useRef(false), paused = useRef(false), busy = useRef<Promise<boolean> | null>(null);
  const generation = useRef(0), firstDirty = useRef(0), lastDirty = useRef(0);
  const mounted = useRef(true), titleRef = useRef<HTMLTextAreaElement>(null);
  const key = useRef(document?.id || 'new');
  const savedCallback = useRef(onSaved); savedCallback.current = onSaved;
  const keyHandler = useRef<(event: KeyboardEvent) => boolean>(() => false);
  const composing = useRef(false);
  useEffect(() => {
    const title = titleRef.current;
    if (title) { title.style.height = 'auto'; title.style.height = `${title.scrollHeight}px`; }
  }, [form.title, ready]);
  const editor = useEditor({
    extensions, content: empty, autofocus: false, editable: false,
    editorProps: {
      attributes: { class: 'kb-prose', 'aria-label': '文档正文' },
      handleKeyDown: (_view, event) => keyHandler.current(event),
      handleDOMEvents: {
        compositionstart: () => { composing.current = true; return false; },
        compositionend: () => { composing.current = false; return false; },
        blur: () => { composing.current = false; return false; },
      },
    },
    onUpdate: ({ editor }) => { change({ editorContent: editor.getJSON() }); setSlashDismissed(false); },
    onSelectionUpdate: () => { setTick(n => n + 1); setSlashIndex(0); setSlashDismissed(false); },
  });
  async function backup(value?: Draft) {
    try { await writeDraft(key.current, value); if (mounted.current) setBackupError(''); return true; }
    catch { if (mounted.current) setBackupError('本地草稿备份失败，请保持页面打开或导出草稿。'); return false; }
  }
  function change(patch: Partial<Draft>) {
    const next = { ...live.current, ...patch, updatedAt: Date.now() };
    live.current = next; setForm(next); generation.current++; dirty.current = true;
    firstDirty.current ||= Date.now(); lastDirty.current = Date.now();
    setStatus(paused.current ? '保存失败' : '未保存'); void backup(next);
  }
  const flush = useRef<() => Promise<boolean>>(async () => true);
  flush.current = async () => {
    if (busy.current) { const ok = await busy.current; return ok && dirty.current ? flush.current() : ok; }
    if (!dirty.current) return true;
    if (composing.current || editor?.view.composing) return false;
    if (paused.current || !ready || unsupported || recovery) return false;
    const snapshot = { ...live.current }, gen = generation.current;
    const content = markdown.serialize(snapshot.editorContent);
    if (!snapshot.id && !snapshot.title.trim() && !content.trim()) { dirty.current = false; await backup(); return true; }
    setStatus('保存中'); setError('');
    const pending = (async () => {
      try {
        const saved = await request<KnowledgeDocument>(snapshot.id ? `/${snapshot.id}` : '', {
          method: snapshot.id ? 'PATCH' : 'POST',
          body: JSON.stringify({
            title: snapshot.title.trim() || '未命名文档', category: snapshot.category,
            tags: [...new Set(snapshot.tags.split(/[,，]/).map(t => t.trim()).filter(Boolean))],
            evidence: snapshot.evidence.trim() || '个人笔记；待补充实际验证与来源。',
            editorContent: snapshot.editorContent, ...(snapshot.id ? { version: snapshot.version } : { clientRequestId: snapshot.clientRequestId }),
          }),
        });
        const oldKey = key.current; key.current = saved.id;
        live.current = { ...live.current, id: saved.id, version: saved.version };
        const sameSaved = saved.content === content && saved.title === (snapshot.title.trim() || '未命名文档')
          && saved.category === snapshot.category && saved.evidence === (snapshot.evidence.trim() || '个人笔记；待补充实际验证与来源。')
          && JSON.stringify(saved.tags) === JSON.stringify([...new Set(snapshot.tags.split(/[,，]/).map(t => t.trim()).filter(Boolean))]);
        if (generation.current === gen && sameSaved) {
          dirty.current = false; firstDirty.current = 0;
          live.current = { ...live.current, title: saved.title };
          await backup(); setStatus(dirty.current ? '未保存' : '已保存');
        } else { firstDirty.current = lastDirty.current; await backup(live.current); setStatus('未保存'); }
        if (oldKey !== key.current) await writeDraft(oldKey).catch(() => {});
        if (mounted.current) { setForm(live.current); savedCallback.current(saved); }
        return true;
      } catch (cause) {
        paused.current = true; setStatus('保存失败');
        setError(cause instanceof KnowledgeError && cause.status === 409
          ? '文档已在其他页面更新，自动保存已暂停。请查看服务器内容，保留草稿后再合并。'
          : cause instanceof Error ? cause.message : '保存失败');
        await backup(live.current); return false;
      } finally { busy.current = null; }
    })();
    busy.current = pending; return pending;
  };
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    if (!editor) return;
    let active = true;
    try {
      if (document && !document.editorContent) {
        initial.current.editorContent = convertLegacy(document.content);
      }
      editor.commands.setContent(initial.current.editorContent, { emitUpdate: false });
      live.current = { ...initial.current }; setForm(live.current);
    } catch { setUnsupported(true); editor.setEditable(false, false); }
    void readDraft(key.current).then(draft => {
      if (!active) return;
      if (draft) { setRecovery(draft); editor.setEditable(false, false); }
      setReady(true);
      if (!document && !draft) titleRef.current?.focus();
    }).catch(() => { if (active) { setReady(true); setBackupError('无法读取本地草稿。'); } });
    return () => { active = false; };
  }, [editor]);
  useEffect(() => { editor?.setEditable(ready && !unsupported && !recovery, false); }, [editor, ready, unsupported, recovery]);
  useEffect(() => {
    const timer = setInterval(() => {
      if (dirty.current && !paused.current && !busy.current && !composing.current && !editor?.view.composing &&
        (Date.now() - lastDirty.current >= 1000 || Date.now() - firstDirty.current >= 10000)) void flush.current();
    }, 250);
    const unload = (event: BeforeUnloadEvent) => { if (dirty.current || busy.current) { event.preventDefault(); event.returnValue = ''; } };
    const saveKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') { event.preventDefault(); void flush.current(); }
    };
    window.addEventListener('beforeunload', unload); window.addEventListener('keydown', saveKey);
    return () => { clearInterval(timer); window.removeEventListener('beforeunload', unload); window.removeEventListener('keydown', saveKey); };
  }, [editor]);
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    (dirty.current || !!busy.current || !!recovery) && currentLocation.pathname + currentLocation.search !== nextLocation.pathname + nextLocation.search);
  useEffect(() => {
    if (blocker.state === 'blocked') void flush.current().then(ok => { if (ok) blocker.proceed(); });
  }, [blocker.state]);

  if (!editor) return <p>正在加载编辑器…</p>;
  const before = editor.state.selection.$from.parent.textBetween(0, editor.state.selection.$from.parentOffset, undefined, '\ufffc');
  const match = editor.state.selection.empty && editor.isActive('paragraph') && !slashDismissed ? /^\/([^\n/]*)$/.exec(before) : null;
  const filtered = match ? commands.filter(c => c.name.includes(match[1])) : [];
  const runSlash = (index: number) => {
    const command = filtered[index]; if (!command || !match) return;
    editor.chain().focus().deleteRange({ from: editor.state.selection.from - before.length, to: editor.state.selection.from }).run();
    command.run(editor); setSlashDismissed(true);
  };
  keyHandler.current = event => {
    if (event.isComposing || composing.current || editor.view.composing || !match) return false;
    if (event.key === 'Escape') { setSlashDismissed(true); return true; }
    if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
      setSlashIndex(i => (i + (event.key === 'ArrowDown' ? 1 : -1) + Math.max(filtered.length, 1)) % Math.max(filtered.length, 1)); return true;
    }
    if (event.key === 'Enter' && filtered.length) { runSlash(Math.min(slashIndex, filtered.length - 1)); return true; }
    return false;
  };
  const outline: { text: string; pos: number; level: number }[] = [];
  editor.state.doc.descendants((node, pos) => { if (node.type.name === 'heading') outline.push({ text: node.textContent || '未命名标题', pos, level: node.attrs.level }); });
  const exportDraft = () => downloadMarkdown(form.title || '未命名草稿', unsupported ? document?.content || '' : markdown.serialize(live.current.editorContent));
  const caret = match ? editor.view.coordsAtPos(editor.state.selection.from) : null;
  const menuStyle = caret ? {
    position: 'fixed' as const,
    left: Math.max(12, Math.min(caret.left, window.innerWidth - 292)),
    top: caret.bottom + 280 < window.innerHeight ? caret.bottom + 6 : Math.max(12, caret.top - 286),
  } : undefined;
  const linkRect = linkOpen ? (() => {
    const { from, to } = editor.state.selection;
    const start = editor.view.coordsAtPos(from);
    const end = editor.view.coordsAtPos(to);
    const left = Math.max(12, Math.min((start.left + end.left) / 2, window.innerWidth - 340));
    const top = Math.min(start.top, end.top);
    const below = top < 64;
    return {
      position: 'fixed' as const,
      left,
      top: below ? Math.max(12, Math.max(start.bottom, end.bottom) + 8) : Math.max(12, top - 54),
    };
  })() : undefined;
  const disabled = !ready || unsupported || !!recovery;
  const openLink = () => { if (!disabled) { setHref(editor.getAttributes('link').href || ''); setLinkOpen(true); } };
  const formatting = <><Button disabled={disabled} title="加粗" aria-label="加粗" aria-pressed={editor.isActive('bold')} onClick={() => editor.chain().focus().toggleBold().run()}><Bold size={16}/></Button>
    <Button disabled={disabled} title="斜体" aria-label="斜体" aria-pressed={editor.isActive('italic')} onClick={() => editor.chain().focus().toggleItalic().run()}><Italic size={16}/></Button>
    <Button disabled={disabled} title="删除线" aria-label="删除线" onClick={() => editor.chain().focus().toggleStrike().run()}><Strikethrough size={16}/></Button>
    <Button disabled={disabled} title="行内代码" aria-label="行内代码" onClick={() => editor.chain().focus().toggleCode().run()}><Code size={16}/></Button>
    <Button disabled={disabled} title="链接" aria-label="链接" onClick={openLink}><Link size={16}/></Button></>;
  return <div className="kb-edit-layout" data-render={tick}>
    <div className="kb-edit-main">
      <div className="kb-edit-toolbar" role="toolbar" aria-label="文档工具栏">
        <select aria-label="插入内容" value="" disabled={disabled} onChange={e => { commands[Number(e.target.value)]?.run(editor); }}><option value="">插入</option>{commands.map((c, i) => <option value={i} key={c.name}>{c.name}</option>)}</select>
        {formatting}
        <Button title="撤销" aria-label="撤销" disabled={disabled || !editor.can().undo()} onClick={() => editor.chain().focus().undo().run()}><Undo2 size={16}/></Button>
        <Button title="重做" aria-label="重做" disabled={disabled || !editor.can().redo()} onClick={() => editor.chain().focus().redo().run()}><Redo2 size={16}/></Button>
        <span className="kb-save-status" role="status">{status}</span>
        <Button title="文章大纲" aria-label="文章大纲" onClick={() => setOutlineOpen(!outlineOpen)}><ListTree size={16}/></Button>
        <details className="kb-more" onKeyDown={event => {
          if (event.key === 'Escape') { event.currentTarget.open = false; event.currentTarget.querySelector('summary')?.focus(); }
        }}><summary aria-label="更多操作"><MoreHorizontal size={18}/></summary><div>
          <Button onClick={exportDraft}><Download size={16}/>导出 Markdown</Button>
          <Button onClick={() => void flush.current()}><Save size={16}/>立即保存</Button>
          {document && <><Button onClick={async () => {
            if (!await flush.current()) return;
            try { const saved = await request<KnowledgeDocument>(`/${live.current.id}`, { method: 'PATCH', body: JSON.stringify({ version: live.current.version, favorite: !document.favorite }) }); live.current.version = saved.version; savedCallback.current(saved); } catch (e) { setError(String(e)); }
          }}>{document.favorite ? '取消收藏' : '收藏'}</Button><Button onClick={async () => {
            if (!await flush.current()) return;
            try { const saved = await request<KnowledgeDocument>(`/${live.current.id}`, { method: 'PATCH', body: JSON.stringify({ version: live.current.version, reviewed: true }) }); live.current.version = saved.version; savedCallback.current(saved); } catch (e) { setError(String(e)); }
          }}>标记已回顾</Button></>}
        </div></details>
      </div>
      {backupError && <p role="alert" className="kb-error">{backupError}</p>}
      {error && <div className="kb-error" role="alert">{error}<div className="kb-actions">
        <Button disabled={error.includes('其他页面')} onClick={() => { paused.current = false; void flush.current(); }}>重试保存</Button>
        <Button onClick={exportDraft}>导出草稿</Button>
        {live.current.id && <Button onClick={async () => { try { setLatest(await request<KnowledgeDocument>(`/${live.current.id}`)); } catch (e) { setError(String(e)); } }}>查看服务器内容</Button>}
      </div></div>}
      {latest && <section className="kb-latest"><h3>服务器版本 v{latest.version}</h3><pre>{latest.content}</pre><Button onClick={() => {
        if (!window.confirm('放弃本地修改并读取服务器版本？')) return;
        dirty.current = false; void backup().then(() => window.location.reload());
      }}>放弃草稿并重新加载</Button><Button onClick={() => setLatest(undefined)}>关闭</Button></section>}
      {recovery && <div className="kb-error">发现尚未同步的本地草稿。<div className="kb-actions">
        <Button onClick={() => {
          const recovered = recovery; setRecovery(undefined); editor.setEditable(true, false);
          editor.commands.setContent(recovered.editorContent, { emitUpdate: false });
          live.current = recovered; change(recovered);
          void backup(live.current).then(ok => ok ? removeRecoveredDraft(recovered) : undefined).catch(() => setBackupError('旧草稿清理失败，可稍后重试。'));
          if (document && recovered.version !== document.version) { paused.current = true; setError('文档已在其他页面更新，请查看服务器内容后合并。'); }
        }}>恢复草稿</Button>
        <Button onClick={() => downloadMarkdown(recovery.title, markdown.serialize(recovery.editorContent))}>导出草稿</Button>
        <Button onClick={() => { if (window.confirm('丢弃未同步草稿？')) { void removeRecoveredDraft(recovery).catch(() => setBackupError('草稿清理失败。')); setRecovery(undefined); editor.setEditable(!unsupported, false); } }}>丢弃草稿</Button>
      </div></div>}
      {blocker.state === 'blocked' && <div role="alert" className="kb-error">尚有内容未保存，暂时保留在当前文档。<div className="kb-actions">
        <Button onClick={() => blocker.reset()}>留在此页</Button>
        <Button onClick={async () => { if (!error.includes('其他页面')) paused.current = false; if (await flush.current()) blocker.proceed(); }}>保存后离开</Button>
        <Button onClick={async () => { if (window.confirm('确定放弃未保存的修改并离开？')) { await backup(); dirty.current = false; blocker.proceed(); } }}>放弃并离开</Button>
      </div></div>}
      <textarea className="kb-title-input" aria-label="文档标题" placeholder="未命名文档" rows={2} maxLength={200} ref={titleRef} disabled={!ready || unsupported || !!recovery}
        value={form.title} onChange={e => change({ title: e.target.value.replace(/\n/g, '') })} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); editor.commands.focus('start'); } }}/>
      <details className="kb-properties"><summary>文档属性 · {form.category} · v{form.version}</summary>
        <fieldset disabled={!ready || unsupported || !!recovery}>
          <label>分类<select value={form.category} onChange={e => change({ category: e.target.value })}>{categories.map(c => <option key={c}>{c}</option>)}</select></label>
          <label>标签<input value={form.tags} onChange={e => change({ tags: e.target.value })}/></label>
          <label>来源与核实情况<input maxLength={255} value={form.evidence} onChange={e => change({ evidence: e.target.value })}/></label>
          {document?.source && <p>原始资料：{document.source}</p>}
        </fieldset>
      </details>
      {unsupported ? <><p className="kb-error">原文包含暂不支持的格式，为避免丢失已保留只读原文。</p><Button onClick={exportDraft}>导出原文</Button><pre className="kb-source">{document?.content}</pre></> : <>
        {linkOpen && <div className="kb-link-editor" style={linkRect}><input autoFocus aria-label="链接地址" value={href} onChange={e => setHref(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') { setLinkOpen(false); editor.commands.focus(); } }}/>
          <Button onClick={() => { if (!/^(https?:\/\/|mailto:|tel:|\/(?!\/)|#)/i.test(href)) { setError('请输入 http、https、mailto、tel 或站内链接'); return; } editor.chain().focus().extendMarkRange('link').setLink({ href }).run(); setLinkOpen(false); }}>应用</Button>
          <Button onClick={() => { editor.chain().focus().extendMarkRange('link').unsetLink().run(); setLinkOpen(false); }}>移除</Button>
          {/^(https?:\/\/|mailto:|tel:|\/(?!\/)|#)/i.test(href) && <a href={href} target="_blank" rel="noreferrer">打开链接</a>}
          <Button onClick={() => { setLinkOpen(false); editor.commands.focus(); }}>关闭</Button>
        </div>}
        {editor.isActive('codeBlock') && <div className="kb-block-tools"><select aria-label="代码语言" value={editor.getAttributes('codeBlock').language || ''} onChange={e => editor.chain().focus().updateAttributes('codeBlock', { language: e.target.value || null }).run()}>
          <option value="">纯文本</option>{['javascript', 'typescript', 'json', 'css', 'html', 'bash', 'python', 'sql'].map(l => <option key={l}>{l}</option>)}</select>
          <Button onClick={() => { void navigator.clipboard.writeText(editor.state.selection.$from.parent.textContent).catch(() => setError('复制失败，请手动选择代码复制。')); }}>复制代码</Button></div>}
        {editor.isActive('table') && <div className="kb-block-tools">
          <Button onClick={() => editor.chain().focus().addRowAfter().run()}>增加行</Button><Button onClick={() => editor.chain().focus().deleteRow().run()}>删除行</Button>
          <Button onClick={() => editor.chain().focus().addColumnAfter().run()}>增加列</Button><Button onClick={() => editor.chain().focus().deleteColumn().run()}>删除列</Button>
          <Button onClick={() => editor.chain().focus().toggleHeaderRow().run()}>切换表头</Button><Button onClick={() => editor.chain().focus().deleteTable().run()}>删除表格</Button>
        </div>}
        {!linkOpen && <BubbleMenu editor={editor}><div className="kb-bubble">{formatting}</div></BubbleMenu>}
        {match && <div className="kb-slash" style={menuStyle} role="listbox" aria-label="插入内容菜单">
          {filtered.length ? filtered.map((c, i) => <Button role="option" aria-selected={i === slashIndex} key={c.name} onMouseDown={e => e.preventDefault()} onClick={() => runSlash(i)}>{c.name}</Button>) : <span>没有匹配的内容</span>}
        </div>}
        <EditorContent editor={editor}/>
      </>}
    </div>
    <aside className={`kb-outline ${outlineOpen ? 'is-open' : ''}`} aria-label="文章大纲">{outline.map(h => <Button key={h.pos} style={{ paddingLeft: (h.level - 1) * 12 + 8 }} onClick={() => {
      const node = editor.view.nodeDOM(h.pos); if (node instanceof HTMLElement) node.scrollIntoView({ block: 'center', behavior: 'smooth' });
      editor.commands.setTextSelection(h.pos + 1); setOutlineOpen(false);
    }}>{h.text}</Button>)}</aside>
  </div>;
}
