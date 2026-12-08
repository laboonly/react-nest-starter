# Embedding 副本与检索对比

## 当前范围

原始 Markdown 继续保存在 MySQL 的 `KnowledgeDocument`，本次不修改正文或原有页面搜索。
新增命令行实验流程：准备副本、调用真实 Embedding 模型、对比关键词与向量检索、保存评测记录。
网页和 MCP 的 `search_knowledge` 仍使用原有关键词接口；尚未接入混合检索、回答生成或自动后台索引。
没有配置模型时只能准备文本副本，不能声称已经完成向量化或获得真实语义检索效果。

## 数据结构

| 表 | 内容 |
| --- | --- |
| KnowledgeDocument | 原始 Markdown，页面编辑与版本冲突逻辑保持原样 |
| KnowledgeEmbeddingCopy | 文档 ID、标题快照、标题与正文的 SHA-256、切分规则版本 |
| KnowledgeEmbeddingChunk | 片段原文、序号、标题路径、原文 UTF-16 起止位置（左闭右开） |
| KnowledgeEmbeddingIndex | 副本 ID、模型配置指纹、状态、维度、按片段序号排列的向量 |
| KnowledgeRetrievalRun | 建索引批次、查询向量化、对比实验的耗时、token、可选估算费用与结果 |

这里的向量先以 MySQL JSON 保存，Node.js 加载后进行精确余弦计算。它适用于当前小型个人语料实验，
不是带 ANN 索引的向量数据库，也不适合直接扩展到大规模生产检索。后续依据数据量与延迟再评估 Qdrant 或 pgvector。
副本与原文关联，删除原文会级联删除对应副本及索引。实验记录独立保留，可能包含查询、命中原文与来源信息。

## 切分与更新

- 按 Markdown ATX 标题组织章节，忽略围栏代码块内部的标题。
- 长章节按最多 1200 个 UTF-16 单位切分，优先在后半段段落边界断开；同章节相邻片段重叠约 160 个单位。
- 这是字符级初版，不是 tokenizer；长代码、表格可能被截断，后续依据召回评测优化。
- 向量输入包含文档标题、章节路径和片段原文；查到结果后返回原文位置以便引用。
- 重复 prepare 幂等；标题或正文变化生成新副本，不覆盖旧副本。收藏、分类、标签、复习日期不参与向量输入，不触发新副本。
- `sourceHash` 是导入文件的历史哈希，`version` 包括收藏等修改，因此本流程使用独立内容哈希。
- 页面保存后需手动重新执行 prepare/embed；没有后台任务。比较时检查当前模型、切分版本和原文哈希，索引覆盖不足会拒绝比较。
- 一个副本全部批次成功后才发布 ready 索引，失败不发布半成品；再次执行可重试，已 ready 副本跳过。
- 失败重试会重新请求该副本，之前成功的批次可能再次计费；所有请求单独记账。进程异常退出的 indexing 状态一小时后可重新领取。
- 历史副本目前不会自动清理；它们不是可在页面回滚的文档历史功能。

## 使用

在项目根目录执行：

```bash
pnpm prisma:generate
pnpm db:migrate
# 不调用外部模型，仅把当前数据库资料切成独立副本
pnpm knowledge:prepare
pnpm knowledge:embedding-status
```

调用真实模型前，在 `apps/api/.env` 本机配置：

```dotenv
EMBEDDING_BASE_URL=https://your-provider.example/v1
EMBEDDING_MODEL=your-embedding-model
EMBEDDING_API_KEY=your-local-secret
# 可选：每百万输入 token 实际单价与币种
EMBEDDING_PRICE_PER_MILLION=0.1
EMBEDDING_CURRENCY=CNY
```

上面的域名、模型与价格都是占位示例，不代表推荐模型或真实报价。选定模型后填入其服务商实际地址和单价。
支持 OpenAI 兼容的 `/embeddings` 接口，要求返回浮点向量和序号；本地兼容服务可不设置密钥。
服务端未提供 `usage.prompt_tokens` 时，token 和估算费用保持 null。
BASE_URL 末尾自动追加 `/embeddings`；禁止携带 URL 凭据、查询参数或重定向。
更换地址或模型产生新配置指纹，避免混用不同模型的向量；相同模型名对应的服务端版本发生变化时，应使用新的版本化模型名。
执行 embed 会把标题和片段发送到所配置的服务，执行 compare 会发送问题。配置与密钥不应提交 Git。

```bash
pnpm knowledge:embed
pnpm knowledge:embedding-status
# --expected 可重复传入，以知识库文档 ID 标注相关答案
pnpm knowledge:compare --query "中文候选词确认时为什么误提交" --expected "<文档ID>" --limit 5
```

`--expected` 是你对正确来源的标注，不是让模型猜测。未标注时输出排名，但命中指标保持 null。
以上命令需要 MySQL，不需要启动 Web/API；脚本由 `dotenv` 加载 API 目录的 `.env`。
CLI 在本机运行，不能直接暴露为未鉴权公网任务接口。现有知识库生产环境保护继续有效。

## 对比口径

- 关键词基线：与现有 API 一致，整句 contains 匹配标题、正文、核实说明，按更新时间降序，非 BM25。
- 向量方法：对当前所有片段做精确余弦排序，每篇文档取最高分片段，再按文档取 Top K，不自动设置相似度阈值。
- 两种方法覆盖同一批当前文档；向量输入与关键词可检索字段仍有区别，结果只能说明这两个具体实现的表现。
- 记录 Hit@K、Recall@K、截断 reciprocal rank；多次人工标注实验后再计算整体命中率和 MRR，单个问题不能说明整体效果。
- 关键词耗时为数据库查询；向量耗时为已加载索引后的模型请求、用量记录入库与排序。另记模型请求、纯排序耗时。
- 公共语料和索引加载、完整 HTTP 链路不计入以上耗时，不应把结果宣传为线上端到端延迟；后续性能评测需补冷启动、加载开销和重复运行的 P50/P95。
- 索引一次性成本记录在 index_batch；每次问题成本记录在 query_embedding；comparison 通过 queryRunId 引用，不重复记账。
- 费用 = 服务返回输入 token × 配置的每百万 token 价格 / 1,000,000。没配置价格就记 null，不猜测实际账单。
- 失败、超时、返回值不合法的请求费用未知，不视为免费；进程崩溃可能来不及写入用量，以服务商账单为准。
- 估算不包含数据库、服务器和生成回答的费用。本阶段尚未接回答模型，不是完整 RAG。

建议首批人工标注 10–20 个真实问题，覆盖准确 API 名称、中文同义改写、跨章节问题和知识库没有答案的问题。
无答案问题先观察最高分及误召回，不把 Top K 返回了内容当成“有答案”。同一评测集固定 K、模型、内容版本和环境后重复运行。

## 验证

```bash
pnpm knowledge:embedding-test
pnpm --filter @starter/api typecheck
```

测试需要本地 MySQL 及本地 HTTP 监听权限。仅为临时测试文档使用模拟向量，结束后清理临时文档、索引与实验记录。
模拟测试验证流程正确性，不作为真实模型召回率、延迟或成本证据。
