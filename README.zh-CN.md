<div align="center">

<img src="./icon.svg" alt="会话谱系" width="72" height="72" />

# 会话谱系 · Session Lineage

**为 DeepSeek Harness 左侧工作区打造的文件树式 Fork 管理插件。**

将分叉会话收拢为可折叠的树形谱系，自动还原历史 Fork 血缘，一键归档整棵探索分支，同时保持对原生工作区栏的极低侵入。

[![npm version](https://img.shields.io/npm/v/@wzy0304/dsh-session-lineage?style=flat-square&color=2563EB)](https://www.npmjs.com/package/@wzy0304/dsh-session-lineage)
[![DSH compatibility](https://img.shields.io/badge/DSH-%3E%3D0.2.2--rc.3%20%3C0.4.0--0%20%7C%7C%20%3E%3D0.4.0--rc.1%20%3C0.5.0--0-0EA5E9?style=flat-square)](https://github.com/deepseek-ai)
[![License: MIT](https://img.shields.io/badge/License-MIT-10B981?style=flat-square)](./LICENSE)

[English](./README.md) · [简体中文](./README.zh-CN.md)

</div>

---

## 为什么需要「会话谱系」？

在 DeepSeek Harness 中多次 Fork 会话探索不同方案时，原生侧边栏会把所有分叉平铺展示。分支一多，就很难看清谁从谁分叉而来，也很难一次性清理掉整条废弃的探索路径。

```text
原生平铺列表                                 会话谱系视图
──────────────────────────────────────      ──────────────────────────────────────
📁 acme-web-app                             📁 acme-web-app
  重构 OAuth2 登录与刷新令牌流程                ∨ 重构 OAuth2 登录与刷新令牌流程
  方案 A：基于 HttpOnly Cookie 轮换              ├─ ∨ 方案 A：基于 HttpOnly Cookie 轮换
  补充并发刷新锁与单测覆盖                        │    ├─ 补充并发刷新锁与单测覆盖
  压测 Token 失效边界场景                        │    └─ 压测 Token 失效边界场景
  方案 B：BFF 网关集中托管会话                    └─ > 方案 B：BFF 网关集中托管会话  +2
  排查 CI 构建缓存偶发失效问题                   排查 CI 构建缓存偶发失效问题
```

**会话谱系（`@wzy0304/dsh-session-lineage`）** 直接在原生左侧工作区栏内提供类似文件树的分叉视图，且**不接管 `sidebar.workspaces` 单例插槽**，完整保留原生搜索、视图选项、弹窗及其他侧边栏插件的扩展能力。

---

## 界面预览

<table>
  <tr>
    <td align="center" width="33%">
      <img src="./docs/assets/lineage-tree-light.png" alt="浅色主题会话谱系" width="260" /><br />
      <sub><b>浅色主题 · 可折叠 Fork 文件树</b></sub>
    </td>
    <td align="center" width="33%">
      <img src="./docs/assets/lineage-tree-dark.png" alt="深色主题自动适配" width="260" /><br />
      <sub><b>深色主题 · 自动跟随宿主 Token</b></sub>
    </td>
    <td align="center" width="33%">
      <img src="./docs/assets/session-context-menu.png" alt="复用原版上下文菜单与快捷操作" width="260" /><br />
      <sub><b>复用原版菜单 · 置顶与归档</b></sub>
    </td>
  </tr>
</table>

---

## 核心特性

| 能力 | 说明 |
| --- | --- |
| **零槽位接管，极低侵入** | 不覆盖 `sidebar.workspaces` 单例槽位；仅在「视图选项」右侧添加一个切换图标，使用原生搜索时自动让位并在清空后无感恢复。 |
| **实时精确记录新 Fork** | 监听 `fork` 和 0.4 的 `forkSession`。成功后记录父会话，仅在指定精确切点时记录序号。保留 Rewind 子会话，排除侧聊和子 Agent。 |
| **自动反推历史 Fork 树** | 针对插件安装前已存在的历史分叉（支持 `A → B → C` 多级嵌套），通过两阶段轻量事件前缀指纹比对（含 `session/end-seed` 边界）自动还原谱系并防止成环。 |
| **已归档父节点灰色占位壳子** | 在隐藏已归档模式下，如果父会话已归档但下属仍有活跃子分支，父节点会以灰色占位壳子保留，维持树形结构完整不散落。 |
| **单会话归档与整棵子树归档并存** | 保留原版单会话归档/恢复，同时为带活跃子分支的父节点提供独立的「归档整棵分支子树」按钮与确认弹窗（支持 `Esc` 关闭）。 |
| **原生菜单、图标与主题跟随** | 完整复用工作区与会话的原生右键 / `...` 菜单、原生 DSH 图标及 `--dsw-alias-*` / `--dsh-sidebar-*` 变量，自动适配深浅色及第三方主题插件。 |
| **聚焦普通会话分叉** | 自动过滤 `origin === 'subagent'` 的子 Agent 会话，仅专注普通对话之间的 Fork 谱系。 |

---

## 快速安装

### 通过 DSH CLI 安装

```bash
dsh plugin --profile <你的profile名> add @wzy0304/dsh-session-lineage
```

### 或在 Profile 的 `package.json` 中声明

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

### 本地开发链接

```bash
git clone https://github.com/ZY-WANG-0304/dsh-session-lineage.git
dsh plugin --profile <你的profile名> add link:/path/to/dsh-session-lineage
```

---

## 日常使用

1. **切换视图**：点击工作区标题栏「视图选项」右侧的会话树图标（一个空心父节点连接两个实心子节点），在原生工作区列表与「会话谱系」之间一键切换。
2. **折叠与筛选**：点击父节点左侧箭头可展开/折叠单棵分支（折叠后右侧显示 `+N` 分支角标）；使用居中快捷栏可一键「全部展开 / 全部折叠 / 显示或隐藏已归档 / 重新扫描历史」，并与原生「视图选项 → 筛选会话」（含「仅显示已归档」）同步联动。
3. **行内快捷操作**：悬停任意会话行即可使用：
   - **`...`** — 打开完整原生上下文菜单（置顶、重命名、分叉、复制 Session ID、在应用中打开、归档及其他插件菜单项）
   - **置顶 / 取消置顶** — 切换会话置顶状态。需要分叉时，在 `...` 菜单中选择分叉。
   - **归档会话** — 仅归档当前单个会话
   - **归档整棵分支子树** — 弹出确认框，一键批量归档该节点及其下全部活跃子分支
   - **移至顶层（解除父级）** — 在子分支右键菜单中可将其解除父级关联，提升为顶层会话
4. **原生搜索无缝衔接**：直接在顶部原生搜索框输入关键字即可触发全量搜索，清空或按 `Esc` 后自动回到谱系视图。

---

## 谱系识别原理与存储

插件按以下优先级合并父子边，并按 Profile 隔离持久化至 `${DSH_PROFILE_DIR}/.plugin-data/dsh-session-lineage/lineage.json`：

1. **显式记录（`runtime-fork` / `manual`）**：运行时拦截 Fork 或用户手动解除关联时写入，优先级最高。
2. **Header 血缘（`header`）**：历史普通 Fork 若仍保留 `header.parentSession`，直接复用。
3. **两阶段前缀反推（`prefix-match`）**：先扫描 `isSeeded` 会话提取 `session/end-seed` 继承边界，再仅针对候选祖先按需计算轻量事件指纹（`type | time | id`），避免全量 JSON 序列化，兼顾多级分叉准确率与毫秒级增量速度。

---

## HTTP / SSE 接口

挂载在 DSH 鉴权 Web 服务下：

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `GET` | `/api/plugins/dsh-session-lineage/lineage` | 获取合并后的谱系边（显式 + 推断）与扫描状态 |
| `POST` | `/api/plugins/dsh-session-lineage/rescan` | 触发增量扫描（带 `?force=1` 触发强制全量重扫） |
| `POST` | `/api/plugins/dsh-session-lineage/link` | 写入或解除（`parentId: null`）显式父子关系（内置防环校验） |
| `GET` | `/api/plugins/dsh-session-lineage/events` | SSE 实时推送流（`event: lineage`） |

---

## 兼容性与许可

- **支持版本**：DeepSeek Harness `>=0.2.2-rc.3 <0.4.0-0 || >=0.4.0-rc.1 <0.5.0-0`（已在 `0.2.2-rc.3` 与 `0.3.0-rc.1` 实机验证通过）。另在 `0.4.0-rc.1` Web 环境验证了多级分叉、重启恢复、无缓存历史重建和树形折叠展开。
- **界面语言**：简体中文（`zh`）、English（`en`）
- **开源协议**：[MIT](./LICENSE) © [ZY-WANG-0304](https://github.com/ZY-WANG-0304)
