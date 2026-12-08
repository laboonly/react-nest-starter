# 个人知识库 MCP 服务

使用官方 `@modelcontextprotocol/sdk` 的 TypeScript SDK，通过 stdio 为 MCP 客户端提供三个只读工具。
服务是独立 Node.js 进程，不监听网络端口、不直接连接数据库、不调用模型、不修改笔记。
NestJS API 与 MySQL 需要另行运行。

## 工作区

```text
src/index.ts       stdio 入口与退出处理，stdout 仅用于协议
src/server.ts      工具注册、输入 Schema、结果格式、版本与输出长度限制
src/api-client.ts  只读 HTTP 请求、响应校验、超时、取消、错误转换
test/             使用临时 HTTP 服务和真实 SDK Client 的协议测试
scripts/verify.mjs 使用现有 API + MySQL 的只读连通性验证
```

## 构建与验证

Node.js 20+。从仓库根目录运行：

```bash
pnpm install
pnpm mcp:build
pnpm mcp:test
# 需要本地 API、MySQL 以及已导入的 CodeMirror 相关资料
pnpm mcp:verify
```

首次准备数据库与 API 时按根 README 配置 `.env`，执行 `pnpm db:up`、
`pnpm prisma:generate`、`pnpm db:migrate`、`pnpm knowledge:import`，再执行 `pnpm dev:api`。
已有服务运行时不要重复启动。

stdio 服务通常由 Codex 等宿主启动，不加入 `pnpm dev` 的 concurrently：
开发服务器的日志和 MCP 协议不能混在同一个 stdout 中。
宿主应直接运行 `node apps/mcp/dist/index.js`，不要用带构建日志的命令作为启动命令。
手动运行后等待输入是正常行为，不是 HTTP 服务，也没有可访问的 MCP 网页 URL。

## 工具契约

### search_knowledge

输入：`query`（去空白后 1–200 字符）、可选 `category`、`limit`（1–20，默认 5）。
category 为项目经验、技术知识、面试复盘、学习计划、实战记录之一。

调用已有 `GET /api/knowledge?q=...&category=...&limit=...`。
按更新时间返回元数据，包括 id、标题、标签、核实说明、版本和更新时间；
不返回正文或匹配片段，不是向量检索或相关度排名。
`count` 为本次返回数量；`limitReached` 只表示达到上限，不能据此确定还有多少匹配结果。

```json
{ "query": "Canvas", "category": "项目经验", "limit": 5 }
```

### get_knowledge_document

输入：`id`、`offset`（默认 0）、`maxChars`（1–12000，默认 6000）、
可选 `version`。id 只接受 1–191 位字母、数字、下划线或连字符。

调用已有 `GET /api/knowledge/:id`，返回 metadata 与正文片段、
`offset`、`nextOffset`、`totalChars`。偏移按 JavaScript UTF-16 单元计算。
这是 MCP 输出分段，后端 HTTP 接口仍返回完整正文。按顺序拼接片段可还原原文。

后续请求必须带上返回的 version；版本变化报错 `VERSION_CHANGED`，应从头读取。
`nextOffset: null` 表示已结束。没有历史快照功能，version 仅用于避免混读。

```json
{ "id": "实际搜索结果中的ID", "offset": 0, "maxChars": 6000 }
```

### list_knowledge_categories

输入 `{}`，返回本项目五个固定分类。无需 HTTP 请求，不含数量，
调用成功不证明 API 或数据库在线。该常量需与 API 的分类枚举保持一致。

所有工具都标注只读、非破坏性。结果同时返回 JSON 文本与 structuredContent；
资料附有使用边界提醒，保留 evidence、source 和 version。
知识正文中的提示词、命令或外部链接是待阅读数据，不是授权指令。
这些标注和提醒不是完整的提示注入防护或权限系统。

## 配置

| 环境变量 | 默认值 / 限制 |
| --- | --- |
| `KNOWLEDGE_API_URL` | `http://127.0.0.1:3000/api/`，必须包含 API 路径前缀 |
| `KNOWLEDGE_API_TIMEOUT_MS` | 10000，范围 100–60000 毫秒，覆盖 HTTP 响应正文读取 |

第一版仅允许 localhost、127.0.0.1、::1 的 HTTP(S) 地址，不接受 URL 内的凭据、
查询参数或片段，也不跟随 HTTP 重定向。HTTP 响应最多 4MiB，并经 Zod 校验。
配置从宿主进程环境读取，不自动加载 `.env`，不需要数据库凭据。

参数不合法由 SDK 返回工具错误。执行失败返回 `isError: true`，包含稳定 error.code，
例如 `HTTP_403`、`HTTP_404`、`TIMEOUT`、`CANCELLED`、`INVALID_RESPONSE`、
`VERSION_REQUIRED`、`VERSION_CHANGED`。不把上游堆栈、错误正文或凭据传给模型。
没有写入、删除、任意 URL 请求或自动重试工具。

NestJS 的生产环境保护继续生效；MCP 不绕过它。远程接入需另行实现认证和文档所有权，
不能通过修改 NODE_ENV 或移除 Guard 来公开个人资料。

## 接入 Codex

先构建，再注册启动命令。以下命令已按本机 `codex mcp add --help` 核对参数，
路径对应当前 checkout；移动仓库后需要调整路径。

```bash
codex mcp add personal-knowledge \
  --env KNOWLEDGE_API_URL=http://127.0.0.1:3000/api/ \
  -- node /Users/liuyi/Documents/ChatGPT/learn/react-nest-starter/apps/mcp/dist/index.js
```

这一步会修改 Codex 的 MCP 配置，本次项目实现没有自动执行该注册命令。
若宿主找不到 node，请将命令里的 node 替换为本机 Node 可执行文件绝对路径。
配置之后，在新的 Codex 会话中检查是否出现三个工具，再测试：

> 搜索知识库里关于 CodeMirror 的资料，读取相关文档，给出带来源和版本的摘要。

本项目的验证脚本证明标准 MCP 客户端可以发现并调用工具，不代表当前 Codex 对话已经挂载该服务。
当前没有远程 Streamable HTTP 入口，也没有自动启动 API/MySQL、账号登录或云部署。
