import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Download, Save, X } from 'lucide-react';
import { categories, downloadMarkdown, request, type KnowledgeDocument, type DocumentInput } from './api';

interface Props {
  document: KnowledgeDocument | null;
  onClose: () => void;
  onSaved: (document: KnowledgeDocument) => void;
}

export default function DocumentEditor({ document, onClose, onSaved }: Props) {
  const initial = {
    title: document?.title ?? '',
    category: document?.category ?? '技术知识',
    content: document?.content ?? '',
    tags: document?.tags.join('，') ?? '',
    evidence: document?.evidence ?? '个人笔记；待补充实际验证与来源。',
  };
  const [form, setForm] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const dirty = JSON.stringify(initial) !== JSON.stringify(form);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (dirty) { event.preventDefault(); event.returnValue = ''; }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  function close() {
    if (!saving && (!dirty || window.confirm('放弃尚未保存的修改？'))) onClose();
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError('');
    const input: DocumentInput = {
      ...form,
      tags: [...new Set(form.tags.split(/[,，]/).map(tag => tag.trim()).filter(Boolean))],
    };
    try {
      const saved = await request<KnowledgeDocument>(document ? `/${document.id}` : '', {
        method: document ? 'PATCH' : 'POST',
        body: JSON.stringify({ ...input, ...(document && { version: document.version }) }),
      });
      onSaved(saved);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '保存失败，草稿仍保留在当前窗口。');
    } finally {
      setSaving(false);
    }
  }

  return (
    <dialog className="kb-editor" ref={dialog} onCancel={event => { event.preventDefault(); close(); }}>
      <form onSubmit={save}>
        <header>
          <h2>{document ? '编辑文档' : '新建文档'}</h2>
          <button type="button" aria-label="关闭编辑" title="关闭编辑" onClick={close} disabled={saving}><X size={18} /></button>
        </header>
        <fieldset disabled={saving}>
          <label>标题<input required maxLength={200} value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} /></label>
          <div className="kb-editor-meta">
            <label>分类<select value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>
              {categories.map(category => <option key={category}>{category}</option>)}
            </select></label>
            <label>标签（逗号分隔）<input value={form.tags} onChange={e => setForm({ ...form, tags: e.target.value })} /></label>
          </div>
          <label>来源与核实情况<input required maxLength={255} value={form.evidence} onChange={e => setForm({ ...form, evidence: e.target.value })} /></label>
          <label>正文（Markdown）<textarea required maxLength={500000} rows={18} value={form.content} onChange={e => setForm({ ...form, content: e.target.value })} /></label>
        </fieldset>
        {error && <p className="kb-error" role="alert">{error} 草稿未丢失，可以先导出留存。</p>}
        <footer>
          <button type="button" onClick={() => downloadMarkdown(form.title || '未命名草稿', form.content)}><Download size={16} />导出草稿</button>
          <button type="submit" className="kb-primary" disabled={saving}><Save size={16} />{saving ? '保存中…' : '保存文档'}</button>
        </footer>
      </form>
    </dialog>
  );
}
