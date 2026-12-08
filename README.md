# React + NestJS Starter

一个用于学习和扩展的 React + NestJS 全栈基础脚手架。

## 技术栈

- Web: React, TypeScript, Vite
- API: NestJS, TypeScript
- Validation: Zod + 自定义 `ZodValidationPipe`
- Database: Prisma + MySQL
- Local database: Docker Compose
- MCP: 官方 TypeScript SDK + stdio，只读访问本地知识库

## 开始使用

需要 Node.js 20+、pnpm 和 Docker。

```bash
pnpm install
cp apps/api/.env.example apps/api/.env
pnpm db:up
pnpm prisma:generate
pnpm db:migrate
pnpm knowledge:import
pnpm dev
```

- Web: http://localhost:5173
- API health check: http://localhost:3000/api/health

Prisma 在首次数据库查询时建立连接。健康检查仅检查 API 是否运行，
不代表数据库连接成功。知识库和聊天记录需要 MySQL；简历页面不依赖数据库。

## 常用命令

```bash
pnpm dev
pnpm build
pnpm typecheck
pnpm db:up
pnpm db:down
```

## Zod 参数校验示例

API 中的 `POST /api/echo` 展示了 Zod 的接入方式：

```bash
curl -X POST http://localhost:3000/api/echo \
  -H 'Content-Type: application/json' \
  -d '{"message":"hello"}'
```

新增接口时，可以为请求体定义一个 Zod schema，然后通过
`@Body(new ZodValidationPipe(schema))` 校验和转换输入。

## AI 助手

启动项目后打开 http://localhost:5173，点击任意页面右下角的 AI 助手按钮。
助手以悬浮窗显示，支持收起、桌面放大与还原、手机全屏；站内切页不会清空草稿或中断生成。
如果端口被占用，请使用 Vite 启动日志中的实际端口。
先在 `apps/api/.env` 配置 `CHAT_BASE_URL`、`CHAT_MODEL`、`CHAT_API_KEY` 并重启 API（完整说明见项目说明页）。支持 Enter 发送、Shift+Enter 换行、输入法保护、停止、重试、重新生成、Markdown、复制与导出。流事件调试默认折叠，仅保留最近 100 条。

接口是 `POST /api/chat/stream`，请求体格式如下：

```json
{
  "message": "请解释一下 SSE 为什么需要缓存"
}
```

服务端转发真实模型增量回复；客户端缓存跨网络分片的 SSE 事件，区分成功、停止和异常断流。聊天消息及图片通过 Prisma 保存到 MySQL，sessionStorage 只保存当前标签页的会话 ID 和窗口开关，不存正文；刷新恢复当前或最近会话，新对话不会删除旧记录。草稿尚未持久化。聊天默认开启 RAG，检索数据库知识笔记与项目说明、开发计划；来源片段和版本随回答保存。运行本地 `BAAI/bge-large-zh-v1.5` 服务与 `pnpm knowledge:vector-index` 后使用混合检索，未就绪时明确回退关键词。可在输入区关闭知识库，使用方式与安装命令见项目说明与 `apps/embedding/README.md`。

## 前端路由

使用 React Router 的浏览器历史路由：

- `/`：实验项目列表。
- `/chat`：兼容旧链接，跳转首页并打开 AI 助手；保留 `?session=...` 深链接的会话恢复。
- `/applications`：简历投递管理，含搜索、状态筛选、编辑、跟进日期、归档恢复与 JSON 导出。
- `/resume`：我的简历，来自 resume 工程 `chatgpt` 分支的简历页面，支持预览和打印；打印隐藏导航和操作栏，项目经验从新一页开始。
- `/knowledge`：个人知识库，支持全文关键词搜索、分类筛选、收藏、Markdown 阅读与编辑、新建、回顾标记和 Markdown 导出。
- `/project`：项目说明，包含技术框架、架构与数据流、目录职责、数据模型、API 参数与错误码、本地运行、部署边界和后续开发计划；正文来自 `docs/项目说明.md`，随代码维护和构建发布。
- 其他路径：404 页面。

`apps/web/src/main.tsx` 挂载 `RouterProvider`，
`apps/web/src/router.tsx` 集中配置路由，
`apps/web/src/App.tsx` 提供公共导航和 `Outlet`，
页面组件放在 `apps/web/src/pages/`，全站助手位于 `apps/web/src/features/chat/`。
收起助手和切页只隐藏窗口，仍继续生成与保存；刷新或关闭标签页才会中断请求。
中断回复恢复为已停止，可重试。保存失败会明确提示，不冒充已保存。

生产部署时，需要让 Web 服务器将前端页面路径回退到 `index.html`，
以支持直接访问或刷新 `/chat` 等地址；`/api` 仍转发给 NestJS，
静态资源仍按实际文件提供，不能被前端回退规则覆盖。

## 简历投递管理

初始数据来自 2026-10-28 已确认的 BOSS 直聘沟通记录：6 家公司，
唯乐高合并保留两位联系人。日期为聊天列表显示日期，不代表准确的投递时间；
未确认的岗位与薪资为空。初始资料位于
`apps/web/src/features/applications/data.ts`，页面位于
`apps/web/src/pages/ApplicationsPage.tsx`。

编辑后保存在当前浏览器当前站点的 localStorage，键名为
`starter.resume-applications.v1`，不依赖 MySQL，不自动读取 BOSS。
不同浏览器、域名或端口的数据不共享；清理网站数据会丢失修改，可使用“导出备份”
下载含归档记录的 JSON。目前导出用于留存，尚无自动导入恢复功能。
初始记录只在没有保存数据时加载，不会覆盖已有修改。
资料包含个人求职记录，发布或分享项目之前应移除这些初始记录。

## 个人知识库

正文、分类、标签、来源说明、收藏、回顾日期和版本号通过 NestJS / Prisma 保存到 MySQL。
数据保存在 Docker 的 `mysql_data` 卷中；关闭或重启浏览器不影响资料。
目前是个人本地版本，还没有账号登录或云端部署。生产环境
（`NODE_ENV=production`）会拒绝知识库接口访问，避免未经认证暴露个人资料。
部署 Vercel 前需要接入账号认证与用户隔离、远程 MySQL、前后端 API 路由及环境配置；
不要通过移除该保护直接公开个人资料。

首次导入 6 篇资料：CodeMirror 协同与诊断、APITable 复习路线、Agent 面试题、
Agent 学习计划、前端与全栈基础复习索引、Canvas 表格交互与性能复盘。
原文位于 `docs/knowledge/` 和学习计划文档；新整理的摘要明确区分本人回答、
历史源码笔记与教学建议，不将计划或代码能力当作个人已完成经历。

```bash
pnpm db:up
pnpm db:migrate
pnpm knowledge:import
# API 启动后运行集成验证；仅创建和清理专用临时文档
pnpm knowledge:verify
```

导入以稳定的 `sourceKey` 去重，记录源文件 SHA-256；重复导入不覆盖数据库中的编辑。
源文件变化会提示手动合并。文档保存使用 `id + version` 条件原子更新，过期写入返回 409。
发生冲突时编辑窗口保留草稿，可导出草稿后重新读取并合并。此版本暂不提供历史版本回滚。
新建文档通过页面录入 Markdown；批量文件导入目前通过上述命令执行。

接口：`GET/POST /api/knowledge`、`GET/PATCH /api/knowledge/:id`。
列表支持 `q`（标题、正文、核实说明）、`category`、`favorite`；列表只返回摘要。
搜索目前使用数据库包含匹配，适用于个人笔记规模，并非向量检索或 RAG。
Markdown 不执行原始 HTML，远程图片不自动加载，外部链接在新标签打开。

## 知识库 MCP

`apps/mcp` 提供 `search_knowledge`、`get_knowledge_document`、
`list_knowledge_categories` 三个只读工具，通过现有 NestJS API 获取资料。
搜索最多返回 20 篇元数据；正文分段读取，保留来源、核实说明和版本。
列表 API 新增可选 `limit` 参数（1–20），省略时保持原有行为。

```bash
pnpm mcp:build
pnpm mcp:test
# 本地 API 与 MySQL 已启动、已导入资料时运行
pnpm mcp:verify
```

完整工具契约、环境变量、错误处理和 Codex 注册命令见
[apps/mcp/README.md](apps/mcp/README.md)。
MCP 进程由宿主通过 stdio 启动，不加入 `pnpm dev`，不另开 HTTP 端口。
根 `pnpm build` 和 `pnpm typecheck` 已包含 MCP 工作区。
当前没有自动修改 Codex 配置，也没有提供远程认证或写入工具。

## Embedding 副本实验

原始 Markdown 保持不变，新增 MySQL 分块副本、独立模型向量索引及持久化对比记录。
`pnpm knowledge:prepare` 只切分入库；配置 `apps/api/.env` 的 `EMBEDDING_*` 后，
执行 `pnpm knowledge:embed` 真实向量化。`pnpm knowledge:compare --query "问题"` 比较现有关键词基线与向量检索。
`pnpm knowledge:embedding-status` 查看当前原文副本及模型索引状态；
`pnpm knowledge:embedding-test` 使用临时文档、模拟服务和真实 MySQL 验证流程。
上述命令属于保留的独立供应商对比实验。聊天另有本地 BGE 混合检索链路，使用 `knowledge:vector-index`；知识库列表和 MCP 的搜索仍为关键词检索。
配置、数据结构、评测与费用口径见 [Embedding 副本与检索对比](docs/Embedding副本与检索对比.md)。
