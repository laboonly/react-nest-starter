import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { BookOpen, Check, Download, FileText, Pencil, Plus, RefreshCw, Search, Star } from 'lucide-react';
import DocumentEditor from '../features/knowledge/DocumentEditor';
import { categories, downloadMarkdown, request, type DocumentSummary, type KnowledgeDocument } from '../features/knowledge/api';
import './knowledge.css';

const date = (value: string) => new Date(value).toLocaleDateString('zh-CN');

export default function KnowledgePage() {
  const [params, setParams] = useSearchParams();
  const selectedId = params.get('id');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [favorites, setFavorites] = useState(false);
  const [documents, setDocuments] = useState<DocumentSummary[]>([]);
  const [document, setDocument] = useState<KnowledgeDocument | null>(null);
  const [loading, setLoading] = useState(true);
  const [reading, setReading] = useState(false);
  const [listError, setListError] = useState('');
  const [detailError, setDetailError] = useState('');
  const [notice, setNotice] = useState('');
  const [revision, setRevision] = useState(0);
  const [editing, setEditing] = useState<KnowledgeDocument | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setListError('');
    const timer = setTimeout(() => {
      const search = new URLSearchParams();
      if (query.trim()) search.set('q', query.trim());
      if (category) search.set('category', category);
      if (favorites) search.set('favorite', 'true');
      request<DocumentSummary[]>(`?${search}`, { signal: controller.signal })
        .then(result => { if (!controller.signal.aborted) setDocuments(result); })
        .catch(error => { if (!controller.signal.aborted) setListError(error.message); })
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, category, favorites, revision]);

  useEffect(() => {
    if (!selectedId && !loading && !listError && documents.length) {
      setParams({ id: documents[0].id }, { replace: true });
    }
  }, [documents, selectedId, loading, listError, setParams]);

  useEffect(() => {
    const controller = new AbortController();
    setDocument(null);
    setDetailError('');
    setNotice('');
    if (!selectedId) { setReading(false); return; }
    setReading(true);
    request<KnowledgeDocument>(`/${encodeURIComponent(selectedId)}`, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setDocument(result); })
      .catch(error => { if (!controller.signal.aborted) setDetailError(error.message); })
      .finally(() => { if (!controller.signal.aborted) setReading(false); });
    return () => controller.abort();
  }, [selectedId, revision]);

  async function update(data: { favorite?: boolean; reviewed?: boolean }) {
    if (!document) return;
    setBusy(true);
    setNotice('');
    try {
      await request<KnowledgeDocument>(`/${document.id}`, {
        method: 'PATCH', body: JSON.stringify({ ...data, version: document.version }),
      });
      setRevision(value => value + 1);
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : '更新失败');
    } finally { setBusy(false); }
  }

  return (
    <main className="kb-page">
      <header className="kb-heading">
        <div><span className="kb-overline"><BookOpen size={16} />学习工作台</span><h1>个人知识库</h1></div>
        <button className="kb-primary" onClick={() => setEditing(null)}><Plus size={17} />新建文档</button>
      </header>
      <div className="kb-layout">
        <aside className="kb-sidebar" aria-label="知识目录">
          <label className="kb-search"><Search size={17} /><input aria-label="搜索文档" placeholder="搜索标题或正文" maxLength={200} value={query} onChange={e => setQuery(e.target.value)} /></label>
          <div className="kb-filters">
            <select aria-label="文档分类" value={category} onChange={e => setCategory(e.target.value)}>
              <option value="">全部分类</option>
              {categories.map(item => <option key={item}>{item}</option>)}
            </select>
            <label><input type="checkbox" checked={favorites} onChange={e => setFavorites(e.target.checked)} />仅收藏</label>
          </div>
          <div className="kb-list-heading"><span>{loading ? '查询中…' : `${documents.length} 篇文档`}</span><button title="刷新知识库" aria-label="刷新知识库" onClick={() => setRevision(value => value + 1)}><RefreshCw size={15} /></button></div>
          {listError ? <p className="kb-error" role="alert">{listError}</p> : (
            <div className="kb-list" aria-busy={loading}>
              {!loading && documents.length === 0 && <p className="kb-muted">没有找到文档。</p>}
              {documents.map(item => (
                <button key={item.id} className={`kb-item ${selectedId === item.id ? 'selected' : ''}`} onClick={() => setParams({ id: item.id })} aria-current={selectedId === item.id ? 'page' : undefined}>
                  <span className="kb-item-category">{item.category}{item.favorite && <Star size={13} fill="currentColor" />}</span>
                  <strong>{item.title}</strong>
                  <span className="kb-item-meta">{item.reviewedAt ? `已回顾 ${date(item.reviewedAt)}` : '待回顾'}<span>v{item.version}</span></span>
                </button>
              ))}
            </div>
          )}
        </aside>
        <section className="kb-reader" aria-label="文档阅读" aria-busy={reading}>
          {reading ? <p className="kb-placeholder" role="status">正在读取文档…</p> : detailError ? <p className="kb-error" role="alert">{detailError}</p> : document ? (
            <>
              <div className="kb-document-heading">
                <div className="kb-tags"><span>{document.category}</span>{document.tags.map(tag => <span key={tag}>#{tag}</span>)}</div>
                <h2>{document.title}</h2>
                <div className="kb-document-meta"><span>更新于 {date(document.updatedAt)} · v{document.version}</span><span>{document.reviewedAt ? `上次回顾 ${date(document.reviewedAt)}` : '尚未回顾'}</span></div>
                <div className="kb-actions">
                  <button onClick={() => setEditing(document)} disabled={busy}><Pencil size={16} />编辑</button>
                  <button onClick={() => void update({ favorite: !document.favorite })} aria-pressed={document.favorite} disabled={busy}><Star size={16} fill={document.favorite ? 'currentColor' : 'none'} />{document.favorite ? '已收藏' : '收藏'}</button>
                  <button onClick={() => void update({ reviewed: true })} disabled={busy}><Check size={16} />标记已回顾</button>
                  <button title="导出 Markdown" aria-label="导出 Markdown" onClick={() => downloadMarkdown(document.title, document.content)}><Download size={16} /></button>
                </div>
                {notice && <p className="kb-error" role="alert">{notice}</p>}
                <div className="kb-evidence"><FileText size={16} /><div>{document.evidence}{document.source && <small>原始资料：{document.source}</small>}</div></div>
              </div>
              <article className="kb-markdown">
                <ReactMarkdown remarkPlugins={[remarkGfm]} components={{
                  a: ({ children, href }) => <a href={href} target="_blank" rel="noreferrer">{children}</a>,
                  img: ({ alt }) => <span className="kb-muted">[图片：{alt || '未命名'}]</span>,
                  table: ({ children }) => <div className="kb-table"><table>{children}</table></div>,
                }}>{document.content}</ReactMarkdown>
              </article>
            </>
          ) : <div className="kb-placeholder"><BookOpen size={28} /><p>选择一篇文档开始回顾</p></div>}
        </section>
      </div>
      {editing !== undefined && <DocumentEditor document={editing} onClose={() => setEditing(undefined)} onSaved={saved => {
        setEditing(undefined);
        setQuery('');
        setCategory('');
        setFavorites(false);
        setParams({ id: saved.id });
        setRevision(value => value + 1);
      }} />}
    </main>
  );
}
