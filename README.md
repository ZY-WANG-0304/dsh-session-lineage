# Session Lineage (`@wzy0304/dsh-session-lineage`)

> **会话谱系** — Manage session fork lineage as a collapsible file-tree view directly inside the DeepSeek Harness (DSH) left workspace sidebar.

English | [中文说明](#中文说明)

---

## Highlights

- **Non-invasive sidebar integration** — Never shadows or replaces the `sidebar.workspaces` singleton slot. Keeps the native workspace header, search bar, view options menu, add-workspace button, dialogs, and other sidebar plugins fully intact.
- **File-tree fork hierarchy** — Adds a **Session lineage** toggle button right next to the native **View options** button. When enabled, forked sessions are nested under their parent with clean tree guide lines (`├` / `│` / `└`, drawn only for fork subtrees), expand/collapse twisties, and `+N` collapsed branch count badges.
- **Real-time recording + historical inference** —
  - Intercepts `sessionController.fork` on the Host to immediately record exact parent-child edges and `forkAtSeq`.
  - Automatically infers historical fork trees (including multi-level forks `A → B → C`) via a fast two-pass event-prefix fingerprint scan across `session/end-seed` boundaries with cycle protection.
- **Workflow-friendly branch management** —
  - **Archived parent placeholder shells**: when a parent session is archived while child branches remain active, the parent stays as a subtle gray placeholder so the tree never breaks.
  - **Single-session & whole-subtree archiving**: preserves individual session archive/restore alongside an independent **Archive entire branch subtree** action with a confirmation modal (`Esc` to cancel).
  - **Quick row fork & native menus**: hover any session row for one-click Fork, Archive, Archive subtree, and native `...` / right-click context menus (Pin, Rename, Fork, Copy Session ID, Open in app, Archive, plus any third-party menu items).
- **Native search, icons, and theming** — Uses the native top search bar seamlessly (auto-yields to native search results when typing and returns on clear), reuses DSH native UI icons with inline SVG fallbacks, and styles exclusively with `--dsw-alias-*` / `--dsh-sidebar-*` tokens so light/dark modes and third-party theme plugins work automatically.
- **Focused scope** — Tracks ordinary session forks only; subagent sessions (`origin === 'subagent'`) are automatically excluded.

## Installation

### Via DSH CLI

```bash
dsh plugin --profile <your-profile> add @wzy0304/dsh-session-lineage
```

### Or via profile `package.json`

Add `@wzy0304/dsh-session-lineage` to `dependencies` and `dsh.profile.bundles` in your profile's `package.json`:

```json
{
  "dependencies": {
    "@wzy0304/dsh-session-lineage": "^0.1.0"
  },
  "dsh": {
    "profile": {
      "bundles": [
        "@deepseek-ai/dsh-base",
        "@deepseek-ai/dsh-web-app",
        "@wzy0304/dsh-session-lineage"
      ]
    }
  }
}
```

### Local development install

```bash
dsh plugin --profile <your-profile> add link:/path/to/dsh-session-lineage
```

## Usage

1. Click the **branch icon** next to **View options** in the left workspace header to toggle between the native workspace list and **Session lineage** view.
2. Use the centered compact action bar to:
   - **Expand all** / **Collapse all** branches
   - **Show / Hide archived** sessions (also synced with the native **View options → Filter** setting, including **Archived only**)
   - **Rescan history** to force a full historical prefix re-inference
3. Hover any session row to:
   - Open the native **`...` context menu** (or right-click anywhere on the row)
   - Click the **Fork** button to branch directly from that session
   - Click **Archive session** (single) or **Archive entire branch subtree** (batch with confirmation)
   - Detach a branch back to top level via right-click → **Detach from parent**

## Compatibility & Storage

| Item | Details |
| --- | --- |
| **DSH version** | `>=0.2.0-alpha.1 <1.0.0` |
| **Locales** | English (`en`), Simplified Chinese (`zh`) |
| **Per-profile storage** | `${DSH_PROFILE_DIR}/.plugin-data/dsh-session-lineage/lineage.json` |

## HTTP API

Exposed under DSH's authenticated web server:

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/plugins/dsh-session-lineage/lineage` | Return merged fork edges (explicit + inferred) and scan metadata |
| `POST` | `/api/plugins/dsh-session-lineage/rescan` | Run incremental scan (`?force=1` for full force rescan) |
| `POST` | `/api/plugins/dsh-session-lineage/link` | Set or detach (`parentId: null`) an explicit parent-child link with cycle validation |
| `GET` | `/api/plugins/dsh-session-lineage/events` | Server-Sent Events (`event: lineage`) stream for live updates |

---

## 中文说明

**会话谱系（`@wzy0304/dsh-session-lineage`）** 是一款面向 DeepSeek Harness（DSH）的左侧工作区增强插件，以类似文件树的方式管理普通会话之间的 Fork 血缘关系。

### 核心特性

- **极低侵入设计**：不接管 `sidebar.workspaces` 单例槽位，保留原生工作区标题栏、搜索框、视图选项、新建工作区及其他插件在左侧工作区区域的所有扩展。
- **文件树式分叉谱系**：在工作区标题栏「视图选项」右侧提供「会话谱系」一键切换按钮；开启后按工作区以树形结构展示会话分叉层级，仅对 Fork 子树绘制连接引导线，支持分支展开/折叠及 `+N` 分支数角标。
- **实时记录 + 历史自动反推**：
  - Host 侧实时拦截 `sessionController.fork`，精确记录新 Fork 的父子关系与分叉位置；
  - 对历史已存在的 Fork 会话，通过两阶段轻量事件前缀指纹比对（含 `session/end-seed` 边界）自动还原多级分叉树，并内置防环检测。
- **贴合日常工作流的细节**：
  - **已归档父节点占位壳子**：隐藏已归档时，若父会话已归档但下属仍有活跃分支，保留灰色占位壳子以维持谱系完整；
  - **单会话归档与整棵子树归档并存**：既保留原版单会话归档/恢复，又为含活跃子分支的父节点提供独立的「归档整棵分支子树」按钮与确认弹窗（支持 `Esc` 关闭）；
  - **复用原版交互与主题**：完整复用原生右键菜单、`...` 上下文菜单、原生顶部搜索与原生 DSH 图标，全面使用 `--dsw-alias-*` / `--dsh-sidebar-*` 主题变量，自动适配深浅模式与第三方主题插件。
- **聚焦普通会话分叉**：自动过滤 `origin === 'subagent'` 的子 Agent 会话。

### 安装方式

```bash
dsh plugin --profile <你的profile名> add @wzy0304/dsh-session-lineage
```

## License

[MIT](./LICENSE)
