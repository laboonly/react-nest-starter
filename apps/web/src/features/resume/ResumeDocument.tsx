import type { ReactNode } from 'react';
import { CodeXml, Mail, Phone } from 'lucide-react';

const SkillTag = ({ children }: { children: ReactNode }) => (
  <span className="skill-tag">{children}</span>
);

const SectionTitle = ({ children }: { children: ReactNode }) => (
  <h2 className="section-title">{children}</h2>
);

export function ResumeDocument() {
  return (
    <article className="resume-document" aria-label="简历正文">
      <header className="resume-header">
        <div>
          <h1>刘毅</h1>
          <p className="target-role">高级前端工程师 · 深圳</p>
        </div>
        <address className="contact-list">
          <a href="mailto:326534215@qq.com">
            <Mail size={18} aria-hidden="true" />
            326534215@qq.com
          </a>
          <a href="tel:15728528873">
            <Phone size={18} aria-hidden="true" />
            15728528873
          </a>
          <a
            href="https://github.com/laboonly"
            target="_blank"
            rel="noreferrer"
          >
            <CodeXml size={18} aria-hidden="true" />
            github.com/laboonly
          </a>
        </address>
        <p className="education-summary">
          湖南科技大学潇湘学院 · 本科 · 计算机科学与技术
        </p>
      </header>

      <section>
        <SectionTitle>个人概述</SectionTitle>
        <p className="summary">
          7 年前端开发经验，聚焦 React、Next.js
          与复杂企业级应用。具备从需求拆解、技术选型、架构设计到上线交付的完整经验；作为
          Star 10K+ 开源项目主力参与者，具备 AI Coding 产品研发及 Codex、Cursor
          辅助开发经验，擅长 CodeMirror 编辑器、Canvas
          渲染、性能优化及协同表格/插件类产品研发。近期通过个人知识库项目实践
          RAG、工具调用与 AI 全栈应用开发。
        </p>
      </section>

      <section>
        <SectionTitle>核心技能</SectionTitle>
        <div className="skills-grid">
          <div className="col-span-full">
            <b>前端应用：</b>
            <SkillTag>React</SkillTag>
            <SkillTag>Next.js</SkillTag>
            <SkillTag>TypeScript</SkillTag>
            企业级应用与插件研发，使用 Zustand / Redux 管理业务状态。
          </div>
          <div className="col-span-full">
            <b>编辑器与渲染：</b>
            <SkillTag>CodeMirror</SkillTag>
            <SkillTag>Canvas</SkillTag>
            具备 LSP 诊断接入、AI Diff 交互、表格渲染迁移及复杂交互性能优化经验。
          </div>
          <div className="col-span-full">
            <b>工程与质量：</b>
            使用 Vite / Webpack 构建前端项目，具备编辑器模块单元测试与增量覆盖率检查经验。
          </div>
          <div className="col-span-full">
            <b>全栈交付：</b>
            基于 Taro、NestJS、Prisma、MySQL 与 Docker
            独立完成小程序、后端 API 及部署。
          </div>
          <div className="col-span-full">
            <b>AI 应用实践：</b>
            <SkillTag>RAG</SkillTag>
            <SkillTag>Tool Calling</SkillTag>
            <SkillTag>MCP</SkillTag>
            在个人项目中实现 BGE 向量与关键词混合检索、只读工具循环、SSE
            流式交互及本地 MCP 知识查询。
          </div>
          <div className="col-span-full">
            <b>AI 辅助开发：</b>
            <SkillTag>Codex</SkillTag>
            <SkillTag>Cursor</SkillTag>
            使用 Codex 推进较大范围的代码修改，使用 Cursor 完成单文件或函数级调整。
          </div>
        </div>
      </section>

      <section>
        <SectionTitle>工作经历</SectionTitle>
        <div className="timeline">
          <div className="experience">
            <div>
              <h3>独立项目开发｜赏金猎人招聘小程序</h3>
              <p>全栈开发 · 前后端研发与部署交付</p>
            </div>
            <time>2025.12 – 2026.06</time>
          </div>
          <div className="experience">
            <div>
              <h3>至简天成（Clacky AI）</h3>
              <p>前端开发工程师 · AI 在线编程工具前端研发</p>
            </div>
            <time>2024 – 2025</time>
          </div>
          <div className="experience">
            <div>
              <h3>维格智数（Vika）</h3>
              <p>高级前端开发工程师</p>
            </div>
            <time>2022 – 2023</time>
          </div>
          <div className="experience">
            <div>
              <h3>虹川科技</h3>
            </div>
            <time>2020 – 2021</time>
          </div>
          <div className="experience">
            <div>
              <h3>MommyDaddyMe</h3>
            </div>
            <time>2017 – 2020</time>
          </div>
        </div>
      </section>

      <section className="projects-section">
        <SectionTitle>项目经验</SectionTitle>
        <article className="project">
          <div className="project-heading">
            <div>
              <h3>个人知识库与 AI 助手</h3>
              <p>React · TypeScript · NestJS · Prisma · MySQL · BGE · MCP</p>
            </div>
            <span>个人项目 · 全栈实践</span>
          </div>
          <ul>
            <li>
              <strong>知识检索：</strong>
              接入本地 bge-large-zh-v1.5，完成文档分块、向量缓存与增量索引；
              通过 RRF 融合关键词与向量结果，向 DeepSeek 提供带来源的上下文，
              索引缺失或服务不可用时回退关键词检索。
            </li>
            <li>
              <strong>工具调用：</strong>
              实现列文件、搜索代码、按行读取的只读工具循环，限制文件范围、读取量与调用次数；
              排查并修复图片历史导致工具禁用的问题，另以本地 MCP 暴露知识查询能力。
            </li>
            <li>
              <strong>交互与验证：</strong>
              实现全站悬浮助手、流式回复、图片输入与多轮上下文；会话及引用快照入库，
              通过版本校验处理保存冲突，使用 Playwright、数据库测试及真实模型调用验证关键链路。
            </li>
          </ul>
        </article>
        <article className="project">
          <div className="project-heading">
            <div>
              <h3>Clacky AI｜AI 在线编程工具</h3>
              <p>React · Next.js · TypeScript · CodeMirror · LSP</p>
            </div>
            <span>前端研发</span>
          </div>
          <ul>
            <li>
              <strong>工作台研发：</strong>
              负责 AI 聊天、在线编辑器与改码流程的核心前端开发，串联自然语言指令、代码生成、Diff
              审阅与修复交互。
            </li>
            <li>
              <strong>诊断与修复：</strong>
              基于 CodeMirror、LSP 与 @codemirror/lint
              实现多语言诊断、错误定位及 Fix in Chat，将编辑器报错接入 AI
              修复流程；补充编辑器核心模块单元测试与增量覆盖率检查。
            </li>
            <li>
              <strong>导航与性能：</strong>
              研发 Minimap，统一展示 AI Diff、搜索、选区与诊断标记，支持改动块快速定位，
              优化大文件跳转及复杂会话下的渲染性能。
            </li>
            <li>
              <strong>改动回溯：</strong>
              参与“时间机器”功能建设，对接 Diff Toolbar 与 IDE Server
              快照协议，支持单文件及批量改动的撤销、恢复和回滚，以及服务端快照持久化。
            </li>
          </ul>
        </article>

        <article className="project">
          <div className="project-heading">
            <div>
              <h3>维格表（Vika）｜多人在线协同表格</h3>
              <p>React · TypeScript · Canvas · 协同编辑</p>
            </div>
            <span>核心开发</span>
          </div>
          <ul>
            <li>
              <strong>渲染架构：</strong>
              主导表格与甘特视图从 DOM 迁移至 Canvas，搭建文本、图片、图形等基础绘制组件，
              支撑多类型单元格渲染。
            </li>
            <li>
              <strong>交互与性能：</strong>
              实现无限列表、冻结列、拖拽填充等表格交互，优化复杂数据场景的编辑与展示性能；
              表格加载速度提升 3 倍，产品运行速度提升 50%。
            </li>
            <li>
              <strong>业务交付：</strong>
              交付单向关联、归档箱与地图插件，支持飞书、Notion、腾讯文档等平台的 iframe
              嵌入、登录与权限接入。
            </li>
          </ul>
        </article>

        <article className="project">
          <div className="project-heading">
            <div>
              <h3>赏金猎人招聘小程序</h3>
              <p>Taro · React · Zustand · NestJS · Prisma · MySQL · Docker</p>
            </div>
            <time>2025.12 – 2026.06</time>
          </div>
          <ul>
            <li>
              <strong>独立交付：</strong>
              负责需求拆解、技术选型、前后端架构、开发自测与部署发布，完成面向个人与企业双角色的招聘小程序。
            </li>
            <li>
              <strong>前后端实现：</strong>
              基于 Taro、React 与 Zustand 完成职位、推荐、审核等 <strong>70+</strong>{' '}
              页面；使用 NestJS、Prisma 与 MySQL 设计实现 <strong>50+</strong> 个 API。
            </li>
          </ul>
        </article>

        <article className="project">
          <div className="project-heading">
            <div>
              <h3>飞书多维表格仪表盘插件</h3>
              <p>React · TypeScript · Zustand · Vite · React DnD</p>
            </div>
            <time>2026.06 – 至今</time>
          </div>
          <ul>
            <li>
              <strong>打印设计器：</strong>
              设计并交付支持文本、图片、表格和 PDF 的拖拽排版工具，实现模板保存与多数据源打印；
              上架飞书插件市场，进入使用排名前十。
            </li>
            <li>
              <strong>轮播图插件：</strong>
              独立完成多维表格数据接入、图文配置、预览与配置持久化，完成内测发布；
              协助飞书团队验证仪表盘 API 并反馈问题。
            </li>
          </ul>
        </article>
      </section>

    </article>
  );
}
