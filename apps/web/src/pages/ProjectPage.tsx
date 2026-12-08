import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, FileCode2 } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import overview from '../../../../docs/项目说明.md?raw';
import embeddingGuide from '../../../../docs/Embedding副本与检索对比.md?raw';
import progress from '../../../../docs/项目实现进度与计划.md?raw';
import './project.css';

const sections = [
  ['overview', '项目概览'],
  ['stack', '技术框架'],
  ['architecture', '架构与数据流'],
  ['directories', '目录与职责'],
  ['database', '数据模型'],
  ['api', 'API 参考'],
  ['development', '本地运行与验证'],
  ['deployment', '部署边界'],
  ['roadmap', '后续开发计划'],
  ['embedding', 'Embedding 副本实验'],
  ['embedding-guide', 'Embedding 副本与检索对比'],
  ['progress', '实现进度与后续计划'],
];

export default function ProjectPage() {
  useEffect(() => {
    const previous = document.title;
    document.title = '项目说明 · 知识库';
    return () => { document.title = previous; };
  }, []);

  return (
    <main className="project-page">
      <header className="project-heading">
        <div>
          <span className="project-label"><FileCode2 size={17} />react-nest-starter</span>
          <h1>项目说明</h1>
        </div>
        <Link to="/knowledge"><BookOpen size={17} />个人知识库</Link>
      </header>
      <div className="project-layout">
        <nav className="project-contents" aria-label="项目说明目录">
          <span>目录</span>
          {sections.map(([id, title], index) => (
            <a key={id} href={`#${id}`}><span>{String(index + 1).padStart(2, '0')}</span>{title}</a>
          ))}
        </nav>
        <article className="project-markdown">
          <ReactMarkdown remarkPlugins={[remarkGfm]} components={{
            h2: ({ children }) => (
              <h2 id={sections.find(([, title]) => title === String(children))?.[0]} tabIndex={-1}>{children}</h2>
            ),
            table: ({ children }) => <div className="project-table" tabIndex={0} role="region" aria-label="说明表格"><table>{children}</table></div>,
          }}>{overview}</ReactMarkdown>
          {[{ id: 'embedding-guide', text: embeddingGuide }, { id: 'progress', text: progress }].map(document => (
            <ReactMarkdown key={document.id} remarkPlugins={[remarkGfm]} components={{
              h1: ({ children }) => <h2 id={document.id} tabIndex={-1}>{children}</h2>,
              h2: ({ children }) => <h3>{children}</h3>,
              h3: ({ children }) => <h4>{children}</h4>,
              table: ({ children }) => <div className="project-table" tabIndex={0} role="region" aria-label="说明表格"><table>{children}</table></div>,
            }}>{document.text}</ReactMarkdown>
          ))}
        </article>
      </div>
    </main>
  );
}
