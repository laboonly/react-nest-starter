import { NavLink, Outlet } from 'react-router-dom';
import { useLayoutEffect, useRef } from 'react';
import { BookOpen, BriefcaseBusiness, FileCode2, FileUser, House, Library } from 'lucide-react';
import FloatingAssistant from './features/chat/FloatingAssistant';

const navigation = [
  { to: '/', label: '首页', icon: House },
  { to: '/applications', label: '简历投递', icon: BriefcaseBusiness },
  { to: '/resume', label: '我的简历', icon: FileUser },
  { to: '/knowledge', label: '个人知识库', icon: BookOpen },
  { to: '/project', label: '项目说明', icon: FileCode2 },
];

function App() {
  const headerRef = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const header = headerRef.current;
    if (!header) return;
    const root = document.documentElement;
    const previous = root.style.getPropertyValue('--site-header-height');
    const measure = () => root.style.setProperty('--site-header-height', `${header.getBoundingClientRect().height}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    return () => {
      observer.disconnect();
      if (previous) root.style.setProperty('--site-header-height', previous);
      else root.style.removeProperty('--site-header-height');
    };
  }, []);

  return (
    <>
      <div id="site-content">
      <header className="site-header" ref={headerRef}>
        <nav className="site-nav" aria-label="主导航">
          <NavLink className="site-brand" to="/" end>
            <span className="site-brand-icon"><Library size={21} aria-hidden="true" /></span>
            <span>知识库</span>
          </NavLink>
          <div className="site-links">
            {navigation.map(({ to, label, icon: Icon }) => (
              <NavLink key={to} to={to} end={to === '/'}>
                <Icon size={16} aria-hidden="true" /><span>{label}</span>
              </NavLink>
            ))}
          </div>
        </nav>
      </header>
      <Outlet />
      </div>
      <FloatingAssistant />
    </>
  );
}

export default App;
