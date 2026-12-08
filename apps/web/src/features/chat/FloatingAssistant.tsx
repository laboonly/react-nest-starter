import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Maximize2, Minimize2, Minus, Sparkles } from 'lucide-react';
import './floating-assistant.css';

const ChatPanel = lazy(() => import('./ChatPanel'));
function wasOpen() {
  try { return sessionStorage.getItem('assistant-open') === 'true'; } catch { return false; }
}

export default function FloatingAssistant() {
  const location = useLocation();
  const legacy = location.pathname === '/chat';
  const [open, setOpen] = useState(() => legacy || wasOpen());
  const [mounted, setMounted] = useState(() => legacy || wasOpen());
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [mobile, setMobile] = useState(() => window.matchMedia('(max-width: 600px)').matches);
  const initialSession = useRef(legacy ? new URLSearchParams(location.search).get('session') ?? undefined : undefined);
  const launcher = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);

  useEffect(() => {
    const query = window.matchMedia('(max-width: 600px)');
    const update = () => setMobile(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  useEffect(() => {
    if (location.pathname === '/chat') { setOpen(true); setMounted(true); }
  }, [location.pathname]);
  useEffect(() => {
    try { sessionStorage.setItem('assistant-open', String(open)); } catch { /* Optional UI preference. */ }
    if (open) panel.current?.focus();
  }, [open]);
  useEffect(() => {
    if (!open || !mobile) return;
    const content = document.getElementById('site-content');
    const overflow = document.body.style.overflow;
    if (content) content.inert = true;
    document.body.style.overflow = 'hidden';
    return () => {
      if (content) content.inert = false;
      document.body.style.overflow = overflow;
    };
  }, [open, mobile]);
  function minimize() {
    setOpen(false);
    requestAnimationFrame(() => launcher.current?.focus());
  }
  return (
    <>
      {mounted && <section ref={panel} id="global-assistant" role="dialog" aria-label="AI 助手"
        aria-modal={mobile && open ? true : undefined} tabIndex={-1} hidden={!open}
        className={`assistant-window${expanded ? ' assistant-expanded' : ''}`} onKeyDown={event => {
          if ((event.target as HTMLElement).closest('dialog[open]')) return;
          if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); minimize(); }
          if (mobile && event.key === 'Tab') {
            const controls = Array.from(panel.current!.querySelectorAll<HTMLElement>(
              'button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), a[href], summary, [tabindex="0"]',
            )).filter(element => element.getClientRects().length > 0);
            const first = controls[0], last = controls.at(-1);
            if (event.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) {
              event.preventDefault(); last?.focus();
            } else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
          }
        }}>
        <header className="assistant-window-header">
          <h2><Sparkles size={19} aria-hidden="true" />AI 助手</h2>
          <div>
            {!mobile && <button type="button" aria-label={expanded ? '还原窗口' : '放大窗口'} title={expanded ? '还原窗口' : '放大窗口'}
              onClick={() => setExpanded(value => !value)}>{expanded ? <Minimize2 size={17} /> : <Maximize2 size={17} />}</button>}
            <button type="button" aria-label="收起 AI 助手" title="收起 AI 助手" onClick={minimize}><Minus size={20} /></button>
          </div>
        </header>
        <div className="assistant-window-content">
          <Suspense fallback={<p className="assistant-loading" role="status">正在加载…</p>}>
            <ChatPanel initialSessionId={initialSession.current} active={open} onBusyChange={setBusy} />
          </Suspense>
        </div>
      </section>}
      <button ref={launcher} type="button" className="assistant-launcher" hidden={open && mobile}
        aria-label={open ? '收起 AI 助手' : '打开 AI 助手'} title={open ? '收起 AI 助手' : busy ? 'AI 助手正在回答' : '打开 AI 助手'}
        aria-expanded={open} aria-controls={mounted ? 'global-assistant' : undefined}
        onClick={() => { if (open) minimize(); else { setMounted(true); setOpen(true); } }}>
        <Sparkles size={24} aria-hidden="true" />
        {busy && <span className="assistant-busy" role="status" aria-label="正在回答" />}
      </button>
    </>
  );
}
