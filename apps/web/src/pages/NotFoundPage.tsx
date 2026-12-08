import { Link } from 'react-router-dom';

export default function NotFoundPage() {
  return (
    <main className="page">
      <div className="app-shell">
        <h1 className="route-title">404 · 页面不存在</h1>
        <p className="not-found-link"><Link to="/">返回首页</Link></p>
      </div>
    </main>
  );
}
