# APITable 项目面试复习路线

整理日期：2026-11-06

## 资料范围

- 用户简历：`/Users/liuyi/Documents/web/resume/src/resume.tsx`
- 公开仓库：https://github.com/apitable/apitable
- 已阅读的本地副本：`/Users/liuyi/Documents/web/apitable`
- 本地提交：`e7a09547b`，2024-05-07，Release: release/1.10 to develop (#1740)。
- 本文依据该历史版本，未核验 GitHub 最新提交。后续版本和用户任职期间的内部版本可能不同。
- 本次为源码阅读和学习路线整理，没有启动项目或执行测试。

区分三类内容：简历中的经历、当前源码证据、补充学习方案。仓库有实现，不代表用户亲自设计或开发了该模块。

## 一、与简历对应的重点

简历记载：主导表格与甘特视图从 DOM 迁移至 Canvas，搭建文本、图片、图形绘制组件；实现无限列表、冻结列、拖拽填充；参与单向关联、归档箱、地图插件与 iframe 平台接入。

优先以这些经历为主线，再追踪相关数据流进入协同核心和 Node 后端。

简历中的“加载速度提升 3 倍、产品运行速度提升 50%”需要补充测量口径，包括数据规模、设备、前后版本、指标定义、工具和采样方式。不能由仓库代码推导出个人业绩或具体性能收益。

## 二、源码架构地图

| 目录 | 已确认的内容 | 复习用途 |
| --- | --- | --- |
| `packages/datasheet` | React、Next.js 前端；Canvas 表格和甘特、DOM 编辑器、虚拟列表等 | 页面、渲染、交互与浏览器性能 |
| `packages/core` | 字段模型、命令管理、撤销管理、Redux 派生数据、JSON0 OT、同步引擎 | 业务逻辑与前后端复用 |
| `packages/room-server` | NestJS、Fastify、Socket.IO、TypeORM，以及协同处理和数据服务 | Node 请求链路、同步与数据一致性 |
| `packages/components`、`icons`、`widget-sdk` | 独立工作区包 | 组件复用、插件边界、Monorepo |
| `backend-server` | Java 后端，仓库文档说明采用 Spring Boot | 理解服务边界，不将所有后端工作归为 Node |
| `.github/workflows`、根目录配置 | pnpm workspace、Nx、CI、Docker 构建 | 构建、测试与交付 |

## 三、常用库要结合什么问题复习

| 库或技术 | 仓库依据 | 要理解的问题 |
| --- | --- | --- |
| Konva / react-konva | 甘特绘制组件封装和 Konva 表格 | Stage、Layer、Group、图形；事件处理；绘制成本与场景图 |
| react-window | 移动表格、记录选择器、看板、画廊等实际引用 | 可视区、动态尺寸、稳定 key、虚拟化与分页的区别 |
| Redux / reselect / re-reselect | core 的 store、rows_calc、calc 等 | 原始状态与派生状态；引用变化；缓存键与失效 |
| Immer | core、Node OT 服务等 | 不可变更新、结构共享、大对象更新成本 |
| ot-json0 | core/engine/ot/index.ts 直接导入并包装为 jot | JSON 路径操作、apply、compose、transform、并发编辑 |
| Socket.IO | 客户端依赖和 Node RoomGateway | 传输与协同算法的区别；房间、确认、重连、重复消息 |
| ahooks | Canvas Stage 的 useMount 等 | 生命周期封装的作用，Hook 不替代业务状态设计 |
| Comlink | 前端 worker/index.ts | Worker 通信、数据复制成本、主线程响应性 |
| NestJS / Fastify | room-server/src/main.ts | DI、Module、Pipe、Interceptor、Filter 和 HTTP 适配器 |
| TypeORM / mysql2 | Node 依赖和 OT 服务事务实现 | 事务、批量写入、版本更新、锁与 ORM 的职责 |
| pnpm / Nx | workspace 配置、根脚本、nx.json | 包依赖图、构建顺序、缓存、跨包复用 |
| Jest / Cypress / fast-check | 测试脚本、测试包、core 测试文件 | 单测、端到端测试、基于性质的测试各自解决什么 |

注意：

- 当前 `pc/worker/index.ts` 中 `const useWorker = false`。有 Worker 和 Comlink 代码，不等于当前版本启用了后台计算。
- Canvas 主表格的可视区域计算有自己的 GridCoordinate，不应把所有表格虚拟化都归功于 react-window。
- 依赖中存在 Yjs、Tiptap、Hocuspocus；workdoc 有 Hocuspocus 服务入口。不能据此说结构化表格协同使用 CRDT，也不能断言完整 workdoc 产品链路已核验。
- Node 本地版本使用 TypeORM。用户招聘小程序使用 Prisma，两者可以对比学习，但不可混写项目经历。
- 这里的 Next.js、NestJS 和 Node 版本是历史版本，不作为新项目的版本推荐。

## 四、渐进复习安排

### 第 1 轮：DOM 到 Canvas 的架构取舍

先回忆当时遇到的真实瓶颈，再讨论为什么选择 Canvas、是否尝试过 DOM 虚拟化，以及引入了哪些交互成本。

源码入口：

- `packages/datasheet/src/pc/components/konva_grid/konva_grid_stage.tsx`
- `packages/datasheet/src/pc/components/gantt_view/gantt_stage/gantt_stage.tsx`
- `packages/datasheet/src/pc/components/gantt_view/hooks/use_gantt_timeline/`

### 第 2 轮：可视区、坐标与冻结列

讨论滚动偏移、行列尺寸、冻结区与滚动区的坐标转换，以及点击命中和边界处理。重点讲方案，不机械考字符计数或 API 名称。

源码入口：

- `packages/datasheet/src/pc/components/konva_grid/model/coordinate/`
- Stage 中的 `getVerticalRangeInfo`、`getHorizontalRangeInfo`、`getMousePosition`
- `packages/datasheet/src/pc/components/konva_grid/model/__tests__/coordinate.test.ts`

### 第 3 轮：编辑与复杂交互

Canvas 负责展示后，如何提供文本输入、中文输入法、选区、复制粘贴和拖拽填充？编辑态与显示态如何切换？

先确认用户负责的实际实现，再阅读 `konva_grid/hooks`、`editors`、`multi_grid` 等目录。

### 第 4 轮：React、状态管理与派生计算

从排序、过滤、分组讨论 Redux 数据组织、reselect 缓存与组件更新。区分“React 少渲染”“计算少执行”和“Canvas 少重绘”。

源码入口：

- `packages/core/src/modules/database/store/selectors/resource/datasheet/rows_calc.ts`
- 同目录 `calc.ts`、`cell_range_calc.ts`
- `packages/datasheet/src/pc/worker/index.ts`，仅作为有实现但当前关闭的方案案例

### 第 5 轮：性能诊断和收益验证

先拆分网络、数据解析、派生计算、React 提交、Canvas 绘制，再选择测量方式。不要把任意慢操作都归因于 DOM，也不要认为 Canvas 一定更快。

产出：用户能解释一个实际优化案例，并说清优化前后指标的口径。无法回忆的数字标为待核对。

### 第 6 轮：从单元格编辑追踪到协同

围绕一次实际单元格修改，追踪命令、operation/action、changeset、版本、服务端确认和广播。

源码入口：

- `packages/core/src/command_manager/`
- `packages/core/src/commands_actions/datasheet.ts`
- `packages/core/src/engine/ot/index.ts`
- `packages/core/src/sync/readme.md`、`room.ts`

已确认：表格核心导入 `ot-json0`。这与 Clacky 的 CodeMirror `ChangeSet` OT 是不同实现。

### 第 7 轮：撤销、断线与恢复

通过 undo_manager、buffer_storage 和 room 的代码，解释未确认操作、已确认历史和用户撤销的区别。

不要沿用“单个 localStorage 文本就解决全部离线恢复”的简化说法；需要进一步核验缓存接口、恢复协议及失败处理。

### 第 8 轮：NestJS 请求与消息处理

先学习 HTTP 和 Socket 两条入口，再比较依赖注入、校验、鉴权、异常和响应处理。

源码入口：

- `packages/room-server/src/main.ts`
- `packages/room-server/src/socket/gateway/room.gateway.ts`
- `packages/room-server/src/socket/services/room/room.service.ts`

main.ts 已确认注册全局 ValidationPipe、异常 Filter、响应 Interceptor；RoomGateway 处理加入房间、离开、修改和光标事件。

### 第 9 轮：服务端 OT、事务与并发

围绕同一张表同时发生两个修改，解释 OT 转换、Redis 锁和数据库事务分别负责什么。

源码入口：

- `packages/room-server/src/database/ot/services/ot.service.ts`
- `packages/room-server/src/database/ot/services/datasheet.ot.service.ts`

已确认前者有资源加锁、版本差异处理、`jot.transformX` 和 TypeORM 事务；后者在事务过程中处理记录修改、changeset 及 revision 等数据。

进一步阅读时要核对提交、广播和异常恢复的先后关系，不能只凭函数名假设一致性已解决。

### 第 10 轮：Node 性能与可观测性

围绕大批量修改、导入导出、复杂计算讨论事件循环阻塞、任务拆分、流、并发上限，以及日志和耗时定位。

`room-server/package.json` 有 Clinic 性能诊断脚本，`fusion.api.filter.ts` 有 Piscina 使用入口；作为学习材料，不作为用户已使用这些工具的证明。

### 第 11 轮：工程化与质量

用共享 core 包解释 Monorepo 的价值和成本，学习 workspace 依赖、ESM/CJS、包入口、Tree Shaking、构建缓存和 CI。

已确认：

- pnpm workspace 包含 `packages/*`。
- Nx 配置 build 依赖上游 build，并缓存 build。
- core 有不同构建脚本，package.json 声明 `sideEffects: false`；讨论这一声明需要怎样的实际约束。
- Next 配置接入 Webpack、包分析及生产环境条件启用的 Sentry。
- CI 存在构建和多模块单元测试任务。
- lint 工作流的一个 ESLint 步骤使用 `continue-on-error: true`，不能把“配置了检查”等同于“所有错误都会阻断发布”。

### 第 12 轮：业务与完整项目口述

回到用户参与的单向关联、归档箱、iframe 接入，讨论关联数据一致性、权限、恢复语义、跨域消息和登录态。

对比招聘小程序的 NestJS + Prisma，以及插件的 React DnD、配置持久化，形成跨项目的方案理解。

## 五、每次复习方式

1. 只选一个真实场景，让用户先说当时如何实现、个人负责哪里。
2. 对照一小段关键源码，补充一个核心原理或库的职责。
3. 追问一次方案取舍或失败场景，不连续堆积问题。
4. 区分“当时已做”“现在从源码确认”“面试时提出的改进”。
5. 每隔几轮整理一段 1-2 分钟口述答案。

用户偏好大方向、解决方案与工程取舍。首次问题建议：当时决定将表格从 DOM 迁移到 Canvas，最主要的性能瓶颈是什么，如何确定瓶颈来自渲染？
