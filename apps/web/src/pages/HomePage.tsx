import { Link } from 'react-router-dom';
import { ArrowUpRight, BookOpen, BriefcaseBusiness, FileCode2, FileUser, MessagesSquare } from 'lucide-react';

const projects = [
  { path: '/project', title: '项目说明', icon: FileCode2, color: 'blue', detail: '技术框架 · 目录与 API · 开发计划' },
  { path: '/knowledge', title: '个人知识库', icon: BookOpen, color: 'green', detail: '项目经验 · 技术复习 · Agent 学习' },
  { path: '/resume', title: '我的简历', icon: FileUser, color: 'rose', detail: '刘毅 · 高级前端工程师' },
  { path: '/applications', title: '简历投递管理', icon: BriefcaseBusiness, color: 'amber', detail: '公司信息 · 投递与跟进记录' },
  { path: '/chat', title: 'AI 流式聊天 Demo', icon: MessagesSquare, color: 'cyan', detail: 'Fetch · SSE · NestJS' },
];

export default function HomePage() {
  return (
    <main className="page">
      <div className="app-shell">
        <h1 className="route-title">实验项目</h1>
        <ul className="experiment-list">
          {projects.map(({ path, title, icon: Icon, color, detail }) => (
            <li key={path}>
              <Link to={path} className={`experiment-card experiment-card-${color}`}>
                <div className="experiment-card-top">
                  <span className="experiment-icon"><Icon size={26} aria-hidden="true" /></span>
                  <ArrowUpRight className="experiment-arrow" size={20} aria-hidden="true" />
                </div>
                <div className="experiment-card-content">
                  <h2>{title}</h2>
                  <span className="experiment-meta">{detail}</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}
