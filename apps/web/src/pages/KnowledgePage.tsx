import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BookOpen, Plus, RefreshCw, Search, Star } from 'lucide-react';
import KnowledgeEditor from '../features/knowledge/KnowledgeEditor';
import { categories, request, type DocumentSummary, type KnowledgeDocument } from '../features/knowledge/api';
import './knowledge.css';

export default function KnowledgePage() {
  const [params, setParams] = useSearchParams();
  const selectedId = params.get('id'), newKey = params.get('new');
  const isNew = newKey !== null;
  const created = useRef<{ id: string; key: string } | null>(null);
  const [query, setQuery] = useState(''), [category, setCategory] = useState('');
  const [favorites, setFavorites] = useState(false);
  const [documents, setDocuments] = useState<DocumentSummary[]>([]);
  const [document, setDocument] = useState<KnowledgeDocument | null>(null);
  const [loading, setLoading] = useState(true), [reading, setReading] = useState(false);
  const [listError, setListError] = useState(''), [detailError, setDetailError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setListError('');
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
    if (!selectedId && !isNew && !loading && !listError && documents.length) setParams({ id: documents[0].id }, { replace: true });
  }, [selectedId, isNew, loading, listError, documents, setParams]);
  useEffect(() => {
    const controller = new AbortController();
    if (selectedId && selectedId === created.current?.id && document?.id === selectedId) return;
    setDocument(null); setDetailError('');
    if (!selectedId || isNew) { setReading(false); return; }
    setReading(true);
    request<KnowledgeDocument>(`/${encodeURIComponent(selectedId)}`, { signal: controller.signal })
      .then(result => { if (!controller.signal.aborted) setDocument(result); })
      .catch(error => { if (!controller.signal.aborted) setDetailError(error.message); })
      .finally(() => { if (!controller.signal.aborted) setReading(false); });
    return () => controller.abort();
  }, [selectedId, newKey]);
  function saved(doc: KnowledgeDocument) {
    setDocument(doc);
    setDocuments(items => items.some(item => item.id === doc.id) ? items.map(item => item.id === doc.id ? doc : item) : [doc, ...items]);
    if (isNew) {
      created.current = { id: doc.id, key: `new-${newKey}` };
      setParams({ id: doc.id }, { replace: true });
    }
  }
  return <main className="kb-page">
    <header className="kb-heading"><div><span className="kb-overline"><BookOpen size={16}/>学习工作台</span><h1>个人知识库</h1></div>
      <button className="kb-primary" onClick={() => setParams({ new: String(Date.now()) })}><Plus size={17}/>新建文档</button>
    </header>
    <div className="kb-layout">
      <aside className="kb-sidebar" aria-label="知识目录">
        <label className="kb-search"><Search size={17}/><input aria-label="搜索文档" placeholder="搜索标题或正文" maxLength={200} value={query} onChange={e => setQuery(e.target.value)}/></label>
        <div className="kb-filters"><select aria-label="文档分类" value={category} onChange={e => setCategory(e.target.value)}><option value="">全部分类</option>{categories.map(c => <option key={c}>{c}</option>)}</select>
          <label><input type="checkbox" checked={favorites} onChange={e => setFavorites(e.target.checked)}/>仅收藏</label></div>
        <div className="kb-list-heading"><span>{loading ? '查询中…' : `${documents.length} 篇文档`}</span><button aria-label="刷新知识库" title="刷新知识库" onClick={() => setRevision(v => v + 1)}><RefreshCw size={15}/></button></div>
        {listError ? <p className="kb-error">{listError}</p> : <div className="kb-list" aria-busy={loading}>
          {!loading && documents.length === 0 && <p className="kb-muted">没有找到文档。</p>}
          {documents.map(item => <button key={item.id} className={`kb-item ${document?.id === item.id ? 'selected' : ''}`} onClick={() => setParams({ id: item.id })}>
            <span className="kb-item-category">{item.category}{item.favorite && <Star size={13}/>}</span><strong>{item.title}</strong>
            <span className="kb-item-meta">{item.reviewedAt ? '已回顾' : '待回顾'}<span>v{item.version}</span></span>
          </button>)}
        </div>}
      </aside>
      <section className="kb-reader kb-reader-editable" aria-label="文档内容" aria-busy={reading}>
        {reading && !isNew ? <p role="status">正在读取文档…</p> : detailError ? <p className="kb-error">{detailError}</p>
          : (isNew || document?.id === selectedId) ? <KnowledgeEditor key={isNew ? `new-${newKey}` : selectedId === created.current?.id ? created.current.key : selectedId} document={isNew ? null : document} onSaved={saved}/>
          : <p className="kb-placeholder">选择或新建一篇文档</p>}
      </section>
    </div>
  </main>;
}
