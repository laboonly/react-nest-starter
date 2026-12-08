import { useEffect } from 'react';
import { Printer } from 'lucide-react';
import { ResumeDocument } from '../features/resume/ResumeDocument';
import './resume.css';

export default function ResumePage() {
  useEffect(() => {
    const previousTitle = document.title;
    document.title = '刘毅 - 高级前端工程师 - 简历';
    return () => { document.title = previousTitle; };
  }, []);

  return (
    <main className="page resume-page">
      <div className="app-shell">
        <header className="resume-page-toolbar">
          <div>
            <p className="resume-version-label">基础版本</p>
            <h1 className="route-title">我的简历</h1>
          </div>
          <button type="button" className="resume-print-button"
            title="打印简历或另存为 PDF" onClick={() => window.print()}>
            <Printer size={17} aria-hidden="true" />
            打印简历
          </button>
        </header>
        <ResumeDocument />
      </div>
    </main>
  );
}
