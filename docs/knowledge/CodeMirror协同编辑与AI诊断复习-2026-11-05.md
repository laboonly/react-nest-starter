# CodeMirror 协同编辑与 AI 诊断复习

日期：2026-11-05

结合 Clacky AI 项目源码，梳理协同编辑、代码诊断和 Fix in Chat。以下区分源码已经确认的实现与仍需核对的业务链路。

## 1. CodeMirror 与协同算法

CodeMirror 是代码编辑器，协同采用什么算法取决于接入的扩展。

本项目使用 `@codemirror/collab`，属于 OT（操作转换）协同方案。接入 Yjs 则是另一种基于 CRDT 的方案，不能把 CodeMirror 本身直接等同于 CRDT。

OT 用于协调并发编辑：多个用户基于不同状态修改文档时，通过转换操作位置等方式，使各端最终得到一致结果。

## 2. 本地更新、网络发送、撤销分组

这三者需要分别理解：

- 编辑事务 Transaction：更新本地文档、选区和编辑器状态。
- 协同发送节流：控制向服务端发送变更的频率。
- 撤销历史分组：将符合条件的连续编辑归为一次撤销。

普通输入会及时更新本地文档。一次事务可以包含多处修改，例如多光标编辑。

项目的协同发送配置了 300ms 的 `throttle`，从待同步列表中获取变更，一次发送可能包含多条更新。这不意味着等用户停止编辑后，本地文档才更新，也不意味着一次网络发送就是一次最小编辑操作或一次撤销。

## 3. 节流与防抖

- throttle（节流）：持续操作期间，仍然按一定频率执行。本项目的协同发送使用这一机制。
- debounce（防抖）：连续触发会推迟执行，通常等待停止操作一段时间后执行，例如搜索输入。

两者都能减少调用次数，但都不能自动解决旧结果覆盖新结果的问题。

## 4. 项目中的协同链路

```text
用户编辑
  ↓
本地文档及时更新，变更进入待同步列表
  ↓
通过 300ms 节流处理发送
  ↓
携带版本号向服务端推送变更
  ↓
处理服务端确认和远端更新
```

主要 API：

- `sendableUpdates`：获取本地尚未被服务端确认的更新。
- `getSyncedVersion`：获取当前已同步的服务端版本。
- `receiveUpdates`：接收服务端更新，处理确认及与本地待同步操作的协调。

项目通信使用 `pushOTUpdates`、`pullOTUpdates`、`syncOTUpdates`，携带版本号和变更记录。

实时协同不代表所有端在任何时刻都完全一致，网络传输和服务端处理仍然需要时间。

## 5. 代码诊断与 setDiagnostics

项目接收 LSP 的 `textDocument/publishDiagnostics` 通知，校验文件 URI，将行、列范围转换为 CodeMirror 文档偏移量，再按诊断来源合并结果：

```ts
view.dispatch(
  setDiagnostics(view.state, combinedDiagnostics)
);
```

`setDiagnostics` 生成诊断状态更新，`dispatch` 应用更新。它不负责发起诊断、防抖或修改文档内容。

单独更新诊断状态不会使 `docChanged` 变成 `true`。监听编辑内容时应区分文档变化与其他状态更新：

```ts
EditorView.updateListener.of((update) => {
  if (!update.docChanged) return;
  // 在此处理文档内容变化。
});
```

## 6. 空诊断结果也需要处理

空数组代表该次检查没有发现错误，不能因为结果为空就跳过更新，否则旧标记会残留。

本项目支持多个诊断来源：用当前来源的新结果替换该来源的旧结果，再与其他来源合并。因此，某一来源返回空数组时，会清除该来源的错误，保留其他来源的错误。

只有完整诊断集合为空时，才相当于清除全部诊断：

```ts
view.dispatch(setDiagnostics(view.state, []));
```

## 7. Fix in Chat

已确认的前端实现：

- 用户点击错误提示中的 Fix in Chat。
- 编辑器将诊断对象和文件路径传给外部 `fixInChatCallback`。
- 上层业务接续 AI 聊天和修复流程。

错误范围只是位置，不是代码内容。AI 还需要获得对应代码，才能进行修复。

如果用户继续编辑，需要关注传入的范围与 AI 读取的内容是否属于对应版本。协同算法本身不会自动保证这一业务条件。

源码能确认文档变化时诊断装饰会映射位置，但不能仅凭这一点断言传给 AI 的范围始终正确。

## 8. 已确认与待核对的边界

源码已确认：

- 使用 CodeMirror 官方 OT 协同扩展。
- 协同发送采用 300ms 节流。
- 处理 LSP 诊断，转换范围并按来源合并。
- 通过 `setDiagnostics` 更新错误标记。
- Fix in Chat 通过外部回调传递诊断对象与文件路径。

仍需结合上层业务或后端核对：

- 外部回调如何控制诊断通知时机。
- AI 如何通过协同服务读取文件。
- 读取内容与前端错误范围如何对应到文档版本。

这份代码存在通过 LSP `textDocument/didChange` 发送完整文档内容的实现，其触发受外部回调控制。因此，不能仅凭目前代码断言“后续诊断始终只通知后端读取文件，不发送内容”。

## 9. 面试口述参考

> 我们基于 CodeMirror 6 的 OT 扩展实现协同编辑。本地编辑及时更新，协同发送采用 300 毫秒节流，携带版本号同步变更。我参与了代码诊断和 AI 修复入口：将后端返回的诊断范围转换为编辑器位置，按来源合并结果，通过 setDiagnostics 更新标记，并将错误上下文通过 Fix in Chat 交给上层 AI 聊天流程。

## 源码索引

仓库：`/Users/liuyi/Documents/web/clacky-ai-paas-frontend`

- `packages/client/src/components/Editor/plugins/collab.ts`：OT 协同、版本、待同步更新及 300ms 节流。
- `packages/client/src/lib/codemirror-languageserver/src/index.ts`：LSP 通知、文档变更发送和诊断结果处理。
- `packages/client/src/components/Editor/plugins/codemirror-lint/lint.ts`：诊断状态、位置映射和 Fix in Chat 回调。

#前端面试/CodeMirror
