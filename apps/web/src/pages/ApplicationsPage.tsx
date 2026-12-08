import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Archive, ArchiveRestore, Download, Pencil, Plus, Search, X } from 'lucide-react';
import {
  readApplications, statuses, storageKey, todayInShanghai,
  type Application, type ApplicationStatus,
} from '../features/applications/data';
import './applications.css';

function downloadJson(contents: string, name: string) {
  const url = URL.createObjectURL(new Blob([contents], { type: 'application/json' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function ApplicationEditor({
  item, onClose, onSave,
}: {
  item: Application | null;
  onClose: () => void;
  onSave: (item: Application) => boolean;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (key: string) => String(form.get(key) ?? '').trim();
    if (!text('company') || !text('contacts')) {
      setFormError('公司与联系人不能为空。');
      return;
    }
    const saved = onSave({
      id: item?.id ?? crypto.randomUUID(),
      company: text('company'),
      contacts: text('contacts'),
      position: text('position'),
      salary: text('salary'),
      lastContact: text('lastContact'),
      followUp: text('followUp'),
      status: text('status') as ApplicationStatus,
      notes: text('notes'),
      archived: item?.archived ?? false,
    });
    if (!saved) setFormError('保存失败，请检查浏览器是否允许本地存储后重试。');
  }

  return (
    <dialog ref={dialogRef} className="application-editor" aria-labelledby="editor-title"
      onCancel={onClose}>
      <form onSubmit={submit}>
        <header className="editor-header">
          <h2 id="editor-title">{item ? '编辑投递记录' : '新增投递记录'}</h2>
          <button type="button" className="icon-button" aria-label="关闭编辑"
            title="关闭编辑" onClick={onClose}><X size={18} /></button>
        </header>
        <div className="editor-fields">
          <label>公司名称<input name="company" required maxLength={100}
            defaultValue={item?.company} autoFocus /></label>
          <label>联系人<textarea name="contacts" required rows={2} maxLength={500}
            defaultValue={item?.contacts} placeholder="姓名 · 职位（多位联系人可换行）" /></label>
          <label>应聘岗位<input name="position" maxLength={150}
            defaultValue={item?.position} placeholder="未确认" /></label>
          <label>薪资范围<input name="salary" maxLength={60}
            defaultValue={item?.salary} placeholder="未确认" /></label>
          <label>最近沟通日期<input name="lastContact" type="date" required
            defaultValue={item?.lastContact ?? todayInShanghai()} /></label>
          <label>下次跟进日期<input name="followUp" type="date"
            defaultValue={item?.followUp} /></label>
          <label>跟进状态<select name="status" defaultValue={item?.status ?? 'sent'}>
            {Object.entries(statuses).map(([value, label]) =>
              <option key={value} value={value}>{label}</option>)}
          </select></label>
          <label className="editor-notes">备注<textarea name="notes" rows={4}
            maxLength={3000} defaultValue={item?.notes} /></label>
        </div>
        {formError && <p className="application-error" role="alert">{formError}</p>}
        <footer className="editor-footer">
          <button type="button" className="quiet-button" onClick={onClose}>取消</button>
          <button type="submit" className="accent-button">保存记录</button>
        </footer>
      </form>
    </dialog>
  );
}

export default function ApplicationsPage() {
  const [loaded] = useState(readApplications);
  const [items, setItems] = useState(loaded.items);
  const [error, setError] = useState(loaded.error);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [view, setView] = useState('active');
  const [sort, setSort] = useState('recent');
  const [editor, setEditor] = useState<Application | 'new' | null>(null);
  const [notice, setNotice] = useState('');
  const today = todayInShanghai();
  const active = items.filter((item) => !item.archived);
  const overdue = (item: Application) => Boolean(item.followUp && item.followUp <= today &&
    !['offer', 'rejected', 'paused'].includes(item.status));
  const search = query.trim().toLocaleLowerCase();
  const visible = items.filter((item) =>
    item.archived === (view === 'archived') &&
    (status === 'all' || item.status === status) &&
    `${item.company} ${item.contacts} ${item.position} ${item.notes}`.toLocaleLowerCase().includes(search),
  ).sort((a, b) => sort === 'company'
    ? a.company.localeCompare(b.company, 'zh-CN')
    : sort === 'followUp'
      ? (a.followUp || '9999').localeCompare(b.followUp || '9999')
      : b.lastContact.localeCompare(a.lastContact));

  function persist(next: Application[], message: string) {
    if (loaded.error) return false;
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setItems(next);
      setError('');
      setNotice(message);
      return true;
    } catch {
      setError('未能保存到本机浏览器，修改尚未生效。请检查存储权限或可用空间。');
      return false;
    }
  }

  function save(item: Application) {
    const exists = items.some((current) => current.id === item.id);
    const next = exists ? items.map((current) => current.id === item.id ? item : current)
      : [...items, item];
    if (!persist(next, `${item.company}：已保存`)) return false;
    setEditor(null);
    return true;
  }

  function exportRecords() {
    try {
      const contents = loaded.error ? localStorage.getItem(storageKey) : JSON.stringify(items, null, 2);
      if (contents === null) throw new Error('No saved data');
      downloadJson(contents, `resume-applications-${today}.json`);
      setNotice(loaded.error ? '已导出原始存储数据' : '已导出全部记录（含归档）');
    } catch {
      setError('导出失败，无法读取本地数据。');
    }
  }

  return (
    <main className="page applications-page">
      <div className="app-shell">
        <header className="applications-header">
          <div>
            <p className="applications-source">BOSS 直聘 / 求职记录</p>
            <h1 className="route-title">简历投递</h1>
          </div>
          <div className="application-actions">
            <button className="quiet-button" onClick={exportRecords}>
              <Download size={16} />导出备份
            </button>
            <button className="accent-button" disabled={Boolean(loaded.error)}
              onClick={() => setEditor('new')}><Plus size={16} />新增记录</button>
          </div>
        </header>

        <dl className="application-summary">
          <div><dt>跟进公司</dt><dd>{active.length}</dd></div>
          <div><dt>等待反馈</dt><dd>{active.filter((i) =>
            ['sent', 'reviewing'].includes(i.status)).length}</dd></div>
          <div><dt>面试中</dt><dd>{active.filter((i) => i.status === 'interview').length}</dd></div>
          <div><dt>到期待跟进</dt><dd>{active.filter(overdue).length}</dd></div>
        </dl>

        <div className="application-filters">
          <label className="application-search">
            <Search size={17} aria-hidden="true" />
            <input aria-label="搜索投递记录" type="search" value={query}
              onChange={(e) => setQuery(e.target.value)} placeholder="搜索公司、联系人、岗位或备注" />
          </label>
          <label>状态<select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="all">全部状态</option>
            {Object.entries(statuses).map(([value, label]) =>
              <option key={value} value={value}>{label}</option>)}
          </select></label>
          <label>范围<select value={view} onChange={(e) => setView(e.target.value)}>
            <option value="active">跟进中</option><option value="archived">已归档</option>
          </select></label>
          <label>排序<select value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="recent">最近沟通优先</option>
            <option value="followUp">跟进日期优先</option>
            <option value="company">公司名称</option>
          </select></label>
        </div>

        {error && <p className="application-error" role="alert">{error}</p>}
        <div className="application-table-meta">
          <span>共 {visible.length} 家公司</span>
          <span role="status">{notice || '保存在当前浏览器 · 不自动同步 BOSS'}</span>
        </div>
        <div className="application-table-wrap" role="region" aria-label="简历投递表格" tabIndex={0}>
          <table className="application-table">
            <caption className="visually-hidden">已交换简历公司的联系人、岗位和跟进记录</caption>
            <thead><tr>
              <th scope="col">公司 / 岗位</th><th scope="col">招聘联系人</th>
              <th scope="col">跟进状态</th><th scope="col">最近沟通</th>
              <th scope="col">下次跟进</th><th scope="col">备注</th><th scope="col">操作</th>
            </tr></thead>
            <tbody>
              {visible.map((item) => (
                <tr key={item.id}>
                  <td><strong className="company-name">{item.company}</strong>
                    <span className="cell-secondary">{item.position || '岗位未确认'}</span>
                    {item.salary && <span className="salary-text">{item.salary}</span>}
                  </td>
                  <td className="contact-cell">{item.contacts}</td>
                  <td><select className={`application-status status-${item.status}`}
                    aria-label={`${item.company}的跟进状态`} value={item.status}
                    disabled={Boolean(loaded.error)}
                    onChange={(e) => persist(items.map((current) => current.id === item.id
                      ? { ...current, status: e.target.value as ApplicationStatus } : current),
                    `${item.company}：状态已更新`)}>
                    {Object.entries(statuses).map(([value, label]) =>
                      <option key={value} value={value}>{label}</option>)}
                  </select></td>
                  <td><time dateTime={item.lastContact}>{item.lastContact}</time></td>
                  <td className={overdue(item) ? 'follow-up-due' : ''}>
                    {item.followUp ? <time dateTime={item.followUp}>{item.followUp}</time> : '未安排'}
                    {overdue(item) && <span className="cell-secondary">待跟进</span>}
                  </td>
                  <td className="notes-cell">{item.notes || '暂无备注'}</td>
                  <td><div className="row-actions">
                    <button className="icon-button" aria-label={`编辑${item.company}`}
                      title="编辑记录" disabled={Boolean(loaded.error)}
                      onClick={() => setEditor(item)}><Pencil size={16} /></button>
                    <button className="icon-button"
                      aria-label={`${item.archived ? '恢复' : '归档'}${item.company}`}
                      title={item.archived ? '恢复跟进' : '归档记录'}
                      disabled={Boolean(loaded.error)}
                      onClick={() => persist(items.map((current) => current.id === item.id
                        ? { ...current, archived: !current.archived } : current),
                      `${item.company}：${item.archived ? '已恢复跟进' : '已归档，可在“已归档”中恢复'}`)}>
                      {item.archived ? <ArchiveRestore size={16} /> : <Archive size={16} />}
                    </button>
                  </div></td>
                </tr>
              ))}
              {visible.length === 0 && <tr><td colSpan={7} className="empty-records">
                {query || status !== 'all' ? '没有匹配的记录' : '暂无记录'}
              </td></tr>}
            </tbody>
          </table>
        </div>
        <p className="application-footnote">
          初始资料核对于 2026-10-28，仅包含当时确认已发送简历的 6 家公司，非完整历史。
          最近沟通为列表显示日期，非准确投递时间；唯乐高合并保留两位联系人。
        </p>
      </div>
      {editor !== null && <ApplicationEditor item={editor === 'new' ? null : editor}
        onClose={() => setEditor(null)} onSave={save} />}
    </main>
  );
}
