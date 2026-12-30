window.__ModuleLoader__.load({
  id: '@wzy0304/dsh-session-lineage',
  factory(require) {
    const React = require('react')
    const ReactDOM = require('react-dom')
    const h = React.createElement

    // Safely resolve native DSH UI icons from the host baseline module table;
    // every icon still has a crisp inline SVG fallback in case an icon name changes in future DSH versions.
    let NativePrimitives = null
    try {
      NativePrimitives = require('@deepseek-ai/dsh-client-ui-primitives')
    } catch {
      NativePrimitives = null
    }

    const API_BASE = '/api/plugins/dsh-session-lineage'
    const DEFAULT_WORKSPACE_DIRECTORY = 'default-workspace'
    const MODE_STORAGE_KEY = 'dsh.session-lineage.enabled.v1'
    const EXPANDED_STORAGE_KEY = 'dsh.session-lineage.expanded.v1'
    const WS_EXPANDED_STORAGE_KEY = 'dsh.session-lineage.ws-expanded.v1'
    const LEGACY_STORAGE_KEYS = {
      mode: 'dsh.workspaceForkTree.enabled.v1',
      expanded: 'dsh.workspaceForkTree.expanded.v1',
      wsExpanded: 'dsh.workspaceForkTree.wsExpanded.v1',
    }
    const NS = 'sessionLineage'

    const DICTS = {
      en: {
        toggleLabel: 'Session lineage',
        toggleTitleEnable: 'Switch to Session lineage view',
        toggleTitleDisable: 'Return to native workspace view',
        modeBadge: 'Session lineage',
        rescan: 'Rescan history',
        showArchived: 'Show archived',
        hideArchived: 'Hide archived',
        rescanning: 'Scanning…',
        expandAll: 'Expand all',
        collapseAll: 'Collapse all',
        expandNode: 'Expand branch',
        collapseNode: 'Collapse branch',
        defaultWorkspace: 'Default workspace',
        ungrouped: 'Ungrouped',
        newSession: 'New Session',
        untitled: 'Untitled',
        moreActions: 'More actions',
        pin: 'Pin session', unpin: 'Unpin session', pinned: 'Pinned',
        unlinkParent: 'Detach from parent',
        emptyWorkspace: 'No sessions',
        emptyAll: 'No sessions yet',
        emptyArchived: 'No archived sessions yet',
        inferredTip: 'Inferred from shared history prefix',
        recordedTip: 'Recorded fork branch',
        manualTip: 'Manually linked branch',
        forkCount: '{n} branches',
        loading: 'Loading session lineage…',
        archiveSession: 'Archive session',
        unarchiveSession: 'Restore session',
        archiveSubtree: 'Archive entire branch subtree ({n})',
        archivedShellTag: 'Archived',
        archivedShellTip: 'Parent session is archived, kept as a placeholder for active branches',
        archiveConfirmTitle: 'Archive branch subtree?',
        archiveConfirmBody: 'Archive "{title}" and all {n} active sessions in this branch subtree?',
        archiveConfirmOk: 'Archive all ({n})',
        archiveConfirmCancel: 'Cancel',
        archivingBusy: 'Archiving…',
      },
      zh: {
        toggleLabel: '会话谱系',
        toggleTitleEnable: '切换到会话谱系视图',
        toggleTitleDisable: '切换回原生工作区视图',
        modeBadge: '会话谱系',
        rescan: '重新扫描历史',
        showArchived: '显示已归档',
        hideArchived: '隐藏已归档',
        rescanning: '扫描中…',
        expandAll: '全部展开',
        collapseAll: '全部折叠',
        expandNode: '展开分支',
        collapseNode: '折叠分支',
        defaultWorkspace: '默认工作区',
        ungrouped: '未分组',
        newSession: '新会话',
        untitled: '未命名',
        moreActions: '更多操作',
        pin: '置顶会话', unpin: '取消置顶', pinned: '已置顶',
        unlinkParent: '移至顶层（解除父级）',
        emptyWorkspace: '暂无会话',
        emptyAll: '暂无会话',
        emptyArchived: '暂无已归档会话',
        inferredTip: '通过历史前缀自动识别的分叉',
        recordedTip: '实时记录的分叉分支',
        manualTip: '手动关联的分支',
        forkCount: '{n} 个分支',
        loading: '正在加载会话谱系…',
        archiveSession: '归档会话',
        unarchiveSession: '取消归档',
        archiveSubtree: '归档整棵分支子树（共 {n} 个会话）',
        archivedShellTag: '已归档',
        archivedShellTip: '父会话已归档，因存在活跃分支而保留占位',
        archiveConfirmTitle: '归档整棵分支子树？',
        archiveConfirmBody: '将同时归档「{title}」及其下全部活跃分支，共 {n} 个会话。归档后仍可在显示归档时恢复。',
        archiveConfirmOk: '全部归档 ({n})',
        archiveConfirmCancel: '取消',
        archivingBusy: '归档中…',
      },
    }

    function readJsonStorage(key, fallback, legacyKey) {
      try {
        const raw = window.localStorage.getItem(key)
        if (raw) return JSON.parse(raw)
        if (legacyKey) {
          const legacyRaw = window.localStorage.getItem(legacyKey)
          if (legacyRaw) {
            const parsed = JSON.parse(legacyRaw)
            window.localStorage.setItem(key, legacyRaw)
            return parsed
          }
        }
        return fallback
      } catch {
        return fallback
      }
    }

    function writeJsonStorage(key, value) {
      try {
        window.localStorage.setItem(key, JSON.stringify(value))
      } catch {
        // Ignore storage errors.
      }
    }

    function formatRelativeTime(ts, isZh) {
      if (!ts || !Number.isFinite(ts)) return ''
      const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000))
      if (diffSec < 60) return isZh ? '刚刚' : 'now'
      const diffMin = Math.floor(diffSec / 60)
      if (diffMin < 60) return isZh ? `${diffMin}分钟` : `${diffMin}m`
      const diffHour = Math.floor(diffMin / 60)
      if (diffHour < 24) return isZh ? `${diffHour}小时` : `${diffHour}h`
      const diffDay = Math.floor(diffHour / 24)
      if (diffDay < 30) return isZh ? `${diffDay}天` : `${diffDay}d`
      const diffMonth = Math.floor(diffDay / 30)
      return isZh ? `${diffMonth}月` : `${diffMonth}mo`
    }

    function createSimpleStore(initialValue) {
      let value = initialValue
      const listeners = new Set()
      return {
        getSnapshot() { return value },
        set(next) {
          const resolved = typeof next === 'function' ? next(value) : next
          if (Object.is(resolved, value)) return
          value = resolved
          for (const listener of listeners) {
            try { listener() } catch {}
          }
        },
        subscribe(listener) {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
      }
    }

    function useStore(store) {
      return React.useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
    }

    // Prefer native DSH icons from @deepseek-ai/dsh-client-ui-primitives with safe SVG fallbacks.
    function IconSessionTree() {
      return h('svg', {
        width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.2, 'aria-hidden': true,
      },
        h('path', { d: 'M2.5 4V11Q2.5 13 4.5 13H5M2.5 8H5.5' }),
        h('circle', { cx: 2.5, cy: 3, r: 1.35 }),
        h('circle', { cx: 6.5, cy: 8, r: 1.43, stroke: 'none', fill: 'currentColor' }),
        h('circle', { cx: 6.5, cy: 13, r: 1.43, stroke: 'none', fill: 'currentColor' }),
        h('path', { strokeLinecap: 'round', strokeWidth: 1.25, d: 'M6 3H14.5M10 8H14.5M10 13H14.5' }),
      )
    }

    function IconBranch({ size = 14 }) {
      const Native = NativePrimitives?.IconBranchOutlineRegular
      if (Native) return h(Native, { size, 'aria-hidden': true })
      return h('svg', {
        width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true,
        style: { flexShrink: 0, display: 'block' },
      },
        h('circle', { cx: 4.5, cy: 3.5, r: 1.75, stroke: 'currentColor', strokeWidth: 1.4 }),
        h('circle', { cx: 4.5, cy: 12.5, r: 1.75, stroke: 'currentColor', strokeWidth: 1.4 }),
        h('circle', { cx: 11.5, cy: 8.5, r: 1.75, stroke: 'currentColor', strokeWidth: 1.4 }),
        h('path', { d: 'M4.5 5.25V10.75M4.5 6.2C4.5 7.8 6.2 8.5 8 8.5H9.75', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round' }),
      )
    }

    function IconChevron({ expanded, size = 12 }) {
      const Native = NativePrimitives?.IconChevronRightOutlineRegular
      const icon = Native
        ? h(Native, { size, 'aria-hidden': true })
        : h('svg', {
            width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true,
            style: { flexShrink: 0, display: 'block' },
          },
            h('path', { d: 'M6 4L10 8L6 12', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' }),
          )
      return h('span', {
        className: 'wft-rotatable',
        'data-expanded': expanded ? 'true' : 'false',
        'aria-hidden': true,
      }, icon)
    }

    function IconPin({ filled }) {
      const Native = filled ? NativePrimitives?.IconPinFillRegular : NativePrimitives?.IconPinOutlineRegular
      if (Native) return h(Native, { size: 14, 'aria-hidden': true })
      return h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', 'aria-hidden': true },
        h('path', { d: 'M10 1.6l4.4 4.4-1.8.6-2.3 3 .1 3.5-7.5-7.5 3.5.1 3-2.3zM6.6 9.4l-4.7 4.7',
          fill: filled ? 'currentColor' : 'none', stroke: 'currentColor', strokeWidth: 1.2, strokeLinejoin: 'round' }))
    }

    function IconFolder({ open, active, size = 16 }) {
      const Native = open ? NativePrimitives?.IconFolderOpenRegular : NativePrimitives?.IconFolderCloseRegular
      const icon = Native
        ? h(Native, { size, 'aria-hidden': true })
        : h('svg', {
            width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true,
            style: { flexShrink: 0, display: 'block' },
          },
            open
              ? h('path', {
                  d: 'M2 4.5C2 3.67 2.67 3 3.5 3H6.2L7.5 4.5H12.5C13.33 4.5 14 5.17 14 6V6.5H3.3L2 11.5V4.5ZM2.4 12.5L3.8 7.5H14.2L12.9 12.3C12.75 12.72 12.35 13 11.9 13H3.2C2.65 13 2.25 12.85 2.4 12.5Z',
                  stroke: 'currentColor', strokeWidth: 1.25, strokeLinejoin: 'round',
                })
              : h('path', {
                  d: 'M2 4.5C2 3.67 2.67 3 3.5 3H6.2L7.5 4.5H12.5C13.33 4.5 14 5.17 14 6V11.5C14 12.33 13.33 13 12.5 13H3.5C2.67 13 2 12.33 2 11.5V4.5Z',
                  stroke: 'currentColor', strokeWidth: 1.25, strokeLinejoin: 'round',
                }),
          )
      return h('span', {
        className: 'wft-folder-wrap',
        'data-active': active ? 'true' : 'false',
        'aria-hidden': true,
      }, icon)
    }

    function IconRefresh({ size = 14, spinning = false }) {
      const Native = NativePrimitives?.IconRefreshOutlineRegular
      const icon = Native
        ? h(Native, { size, 'aria-hidden': true })
        : h('svg', {
            width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true,
            style: { flexShrink: 0, display: 'block' },
          },
            h('path', { d: 'M13.2 8A5.2 5.2 0 1 1 11.7 4.3M13.2 3V5.8H10.4', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' }),
          )
      return h('span', {
        className: spinning ? 'wft-icon-wrap wft-spin' : 'wft-icon-wrap',
        'aria-hidden': true,
      }, icon)
    }

    function IconNewChat({ size = 14 }) {
      const Native = NativePrimitives?.IconNewChatOutlineRegular
      if (Native) return h(Native, { size, 'aria-hidden': true })
      return h('svg', {
        width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true,
        style: { flexShrink: 0, display: 'block' },
      },
        h('circle', { cx: 8, cy: 8, r: 6.2, stroke: 'currentColor', strokeWidth: 1.3 }),
        h('path', { d: 'M8 5.2V10.8M5.2 8H10.8', stroke: 'currentColor', strokeWidth: 1.35, strokeLinecap: 'round' }),
      )
    }

    function IconTriangle({ expanded, size = 12 }) {
      const Native = NativePrimitives?.IconTriangleRightFillRegular
      const icon = Native
        ? h(Native, { size, 'aria-hidden': true })
        : h('svg', {
            width: size, height: size, viewBox: '0 0 16 16', fill: 'currentColor', 'aria-hidden': true,
            style: { flexShrink: 0, display: 'block' },
          },
            h('path', { d: 'M6 4.2L11.2 8L6 11.8V4.2Z' }),
          )
      return h('span', {
        className: 'wft-rotatable',
        'data-expanded': expanded ? 'true' : 'false',
        'aria-hidden': true,
      }, icon)
    }

    function IconArchive({ size = 14 }) {
      const Native = NativePrimitives?.IconArchiveOutlineRegular
      if (Native) return h(Native, { size, 'aria-hidden': true })
      return h('svg', {
        width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true,
        style: { flexShrink: 0, display: 'block' },
      },
        h('rect', { x: 2, y: 2.5, width: 12, height: 3, rx: 0.8, stroke: 'currentColor', strokeWidth: 1.3 }),
        h('path', { d: 'M3.2 5.5V12.2C3.2 12.92 3.78 13.5 4.5 13.5H11.5C12.22 13.5 12.8 12.92 12.8 12.2V5.5', stroke: 'currentColor', strokeWidth: 1.3 }),
        h('path', { d: 'M6.3 8.5H9.7', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round' }),
      )
    }

    function IconArchiveOff({ size = 14 }) {
      const Native = NativePrimitives?.IconArchiveOffOutlineRegular
      if (Native) return h(Native, { size, 'aria-hidden': true })
      return h('svg', {
        width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true,
        style: { flexShrink: 0, display: 'block' },
      },
        h('path', { d: 'M2.2 2.2L13.8 13.8', stroke: 'currentColor', strokeWidth: 1.35, strokeLinecap: 'round' }),
        h('path', { d: 'M6 2.5H13.2C13.64 2.5 14 2.86 14 3.3V4.7C14 5.14 13.64 5.5 13.2 5.5H8.8M3.2 5.5H2.8C2.36 5.5 2 5.14 2 4.7V3.3C2 2.86 2.36 2.5 2.8 2.5H3.2', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round' }),
        h('path', { d: 'M3.2 5.5V12.2C3.2 12.92 3.78 13.5 4.5 13.5H11.2M12.8 9.8V5.5', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round' }),
      )
    }

    function IconArchiveTree({ size = 14 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true,
        style: { flexShrink: 0, display: 'block' },
      },
        h('rect', { x: 1.8, y: 2.2, width: 12.4, height: 2.8, rx: 0.7, stroke: 'currentColor', strokeWidth: 1.25 }),
        h('path', { d: 'M3 5V11.8C3 12.46 3.54 13 4.2 13H11.8C12.46 13 13 12.46 13 11.8V5', stroke: 'currentColor', strokeWidth: 1.25 }),
        h('path', { d: 'M6 7.4V10.6M6 9H10M10 9L8.7 7.8M10 9L8.7 10.2', stroke: 'currentColor', strokeWidth: 1.25, strokeLinecap: 'round', strokeLinejoin: 'round' }),
      )
    }

    function IconRestore({ size = 14 }) {
      const Native = NativePrimitives?.IconUnarchiveOutlineRegular
      if (Native) return h(Native, { size, 'aria-hidden': true })
      return h('svg', {
        width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true,
        style: { flexShrink: 0, display: 'block' },
      },
        h('path', { d: 'M3.5 6.5L6.5 3.5M3.5 6.5L6.5 9.5M3.5 6.5H10C11.66 6.5 13 7.84 13 9.5C13 11.16 11.66 12.5 10 12.5H7.5', stroke: 'currentColor', strokeWidth: 1.35, strokeLinecap: 'round', strokeLinejoin: 'round' }),
      )
    }

    function IconTreeChevrons({ inward = false, size = 14 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true,
        style: { flexShrink: 0, display: 'block' },
      }, h('path', {
        d: inward ? 'M5 3.5L8 6.5L11 3.5M5 12.5L8 9.5L11 12.5' : 'M5 6.5L8 3.5L11 6.5M5 9.5L8 12.5L11 9.5',
        stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round',
      }))
    }

    const CSS_TEXT = `
      /* Allow the native action strip to fit the extra controls, except during search. */
      [data-sidebar-workspace-header] :has(> [data-wft-toggle-host]):not([class*="headerActionsHidden"]) {
        max-width: none;
      }

      .wft-subbar {
        display: flex;
        flex: none;
        justify-content: center;
        gap: 6px;
        padding-bottom: 4px;
      }
      .wft-header-toggle {
        flex: none;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 28px;
        height: 28px;
        border: none;
        border-radius: var(--dsw-radius-sm);
        padding: 0;
        background: transparent;
        cursor: pointer;
        color: var(--dsw-alias-label-secondary);
        transition: background-color 120ms ease, color 120ms ease;
      }
      .wft-header-toggle:hover {
        background: var(--dsw-alias-interactive-bg-hover);
        color: var(--dsw-alias-label-primary);
      }
      .wft-header-toggle[data-active="true"] {
        background: var(--dsw-alias-interactive-bg-hover);
        color: var(--dsw-alias-brand-primary);
      }

      /* Hide only the native list area when Fork Tree mode is active, preserving the native header & dialogs */
      [data-wft-active="true"] > [data-sidebar-list-area] {
        display: none !important;
      }

      .wft-tree-host {
        flex: 1 1 auto;
        min-height: 0;
        display: flex;
        flex-direction: column;
        overflow: hidden;
        color: var(--dsw-alias-label-primary);
      }

      .wft-icon-btn {
        flex: none;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 24px;
        height: 24px;
        border: none;
        border-radius: var(--dsw-radius-sm);
        padding: 0;
        background: transparent;
        color: var(--dsw-alias-label-secondary);
        cursor: pointer;
      }
      .wft-icon-btn:hover {
        background: var(--dsw-alias-interactive-bg-hover);
        color: var(--dsw-alias-label-primary);
      }
      .wft-icon-btn[data-active="true"] {
        color: var(--dsw-alias-brand-primary);
        background: var(--dsw-alias-interactive-bg-hover);
      }

      .wft-scroll {
        flex: 1 1 auto;
        min-height: 0;
        overflow-y: auto;
        overflow-x: hidden;
        padding: 0 0 12px 0;
      }

      .wft-group {
        margin-bottom: 4px;
      }
      .wft-ws-row {
        display: flex;
        align-items: center;
        gap: var(--dsh-sidebar-label-gap);
        height: 32px;
        padding: 0 8px;
        padding-inline-start: calc(var(--dsh-sidebar-row-padding) - var(--dsh-sidebar-paint-inset));
        border-inline: var(--dsh-sidebar-paint-inset) solid transparent;
        background-clip: padding-box;
        box-sizing: border-box;
        border-radius: var(--dsw-radius-md);
        cursor: pointer;
        user-select: none;
        color: var(--dsw-alias-label-primary);
      }
      @media (hover: hover) {
        .wft-ws-row:hover {
          background-color: var(--dsw-alias-interactive-bg-hover);
        }
      }
      .wft-ws-row[data-menu-open="true"] {
        background-color: var(--dsw-alias-interactive-bg-hover);
      }
      .wft-ws-slot {
        flex: none;
        width: 16px;
        height: 20px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
      }
      .wft-ws-row .wft-ws-chevron { display: none; }
      @media (hover: hover) {
        .wft-ws-row:hover .wft-ws-chevron { display: inline-flex; }
        .wft-ws-row:hover .wft-ws-folder { display: none; }
      }
      .wft-ws-label {
        flex: 1;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-size: 14px;
        line-height: 20px;
        font-weight: 400;
      }
      .wft-ws-actions {
        display: none;
        align-items: center;
        gap: 12px;
        flex: none;
      }
      .wft-ws-row:hover .wft-ws-actions,
      .wft-ws-row:has([data-context-menu-trigger][aria-expanded="true"]) .wft-ws-actions,
      .wft-ws-row[data-menu-open="true"] .wft-ws-actions {
        display: inline-flex;
      }

      .wft-node-wrap {
        position: relative;
      }
      .wft-row {
        position: relative;
        display: flex;
        align-items: center;
        height: 32px;
        padding-right: 8px;
        border-inline: var(--dsh-sidebar-paint-inset) solid transparent;
        background-clip: padding-box;
        box-sizing: border-box;
        border-radius: var(--dsw-radius-md);
        cursor: pointer;
        user-select: none;
        color: var(--dsw-alias-label-primary);
        margin-top: 2px;
      }
      @media (hover: hover) {
        .wft-row:hover {
          background-color: var(--dsw-alias-interactive-bg-hover);
        }
      }
      .wft-row[data-selected="true"],
      .wft-row[data-menu-open="true"] {
        background-color: var(--dsw-alias-interactive-bg-hover);
      }
      .wft-row[data-archived="true"] {
        opacity: 0.62;
        color: var(--dsw-alias-label-secondary);
      }
      .wft-row[data-shell="true"] {
        opacity: 0.68;
        color: var(--dsw-alias-label-secondary);
      }
      .wft-row[data-shell="true"] .wft-title {
        font-style: italic;
      }
      .wft-shell-tag {
        flex: none;
        font-size: 10px;
        line-height: 15px;
        padding: 0 4px;
        border-radius: var(--dsw-radius-sm);
        border: 1px solid var(--dsw-alias-border-l1);
        color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
        margin-left: 4px;
      }

      /* Tree guide lines for fork subtrees only (depth >= 1, aligned under parent leading slot) */
      .wft-guides {
        position: absolute;
        top: -2px;
        bottom: 0;
        left: calc(var(--dsh-sidebar-row-padding) - var(--dsh-sidebar-paint-inset));
        pointer-events: none;
        display: flex;
      }
      .wft-guide-col {
        width: 18px;
        height: 100%;
        position: relative;
        flex: none;
      }
      .wft-guide-col[data-line="true"]::before {
        content: '';
        position: absolute;
        left: 7px;
        top: 0;
        bottom: 0;
        width: 1px;
        background: var(--dsw-alias-border-l2);
      }
      .wft-guide-col[data-branch="mid"]::before {
        content: '';
        position: absolute;
        left: 7px;
        top: 0;
        bottom: 0;
        width: 1px;
        background: var(--dsw-alias-border-l2);
      }
      .wft-guide-col[data-branch="mid"]::after,
      .wft-guide-col[data-branch="last"]::after {
        content: '';
        position: absolute;
        left: 7px;
        top: 50%;
        width: 9px;
        height: 1px;
        background: var(--dsw-alias-border-l2);
      }
      .wft-guide-col[data-branch="last"]::before {
        content: '';
        position: absolute;
        left: 7px;
        top: 0;
        height: 50%;
        width: 1px;
        background: var(--dsw-alias-border-l2);
      }

      /* Confirm modal for subtree archive */
      .wft-modal-backdrop {
        position: fixed;
        inset: 0;
        z-index: 9999;
        background: var(--dsw-alias-bg-mask, rgba(0, 0, 0, 0.38));
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
      }
      .wft-modal-card {
        width: 100%;
        max-width: 360px;
        background: var(--dsw-alias-bg-overlay);
        color: var(--dsw-alias-label-primary);
        border: 1px solid var(--dsw-alias-border-l2);
        border-radius: var(--dsw-radius-lg, 12px);
        padding: 16px;
        box-shadow: var(--dsw-shadow-overlay, 0 12px 32px rgba(0, 0, 0, 0.24));
      }
      .wft-modal-title {
        font-size: 14px;
        font-weight: 600;
        margin: 0 0 8px 0;
      }
      .wft-modal-body {
        font-size: 12px;
        line-height: 1.5;
        color: var(--dsw-alias-label-secondary);
        margin: 0 0 14px 0;
      }
      .wft-modal-actions {
        display: flex;
        justify-content: flex-end;
        gap: 8px;
      }
      .wft-btn {
        height: 30px;
        padding: 0 12px;
        border-radius: var(--dsw-radius-sm);
        font-size: 12px;
        font-weight: 500;
        cursor: pointer;
        border: 1px solid var(--dsw-alias-border-l2);
        background: var(--dsw-alias-bg-layer-1);
        color: var(--dsw-alias-label-primary);
      }
      .wft-btn:hover {
        background: var(--dsw-alias-interactive-bg-hover);
      }
      .wft-btn-danger {
        border-color: var(--dsw-alias-state-error-primary);
        background: var(--dsw-alias-state-error-primary);
        color: var(--dsw-alias-bg-base);
      }
      .wft-btn-danger:hover {
        opacity: 0.9;
      }

      .wft-icon-wrap,
      .wft-rotatable,
      .wft-folder-wrap {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }
      .wft-rotatable {
        transform: rotate(0deg);
        transition: transform 140ms ease;
      }
      .wft-rotatable[data-expanded="true"] {
        transform: rotate(90deg);
      }
      .wft-folder-wrap[data-active="true"] {
        color: var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary));
      }

      .wft-twisty {
        flex: none;
        width: 16px;
        height: 20px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        border: none;
        background: transparent;
        padding: 0;
        border-radius: var(--dsw-radius-sm);
        color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
        cursor: pointer;
        outline: none;
      }
      .wft-twisty[data-expanded="false"] {
        color: var(--dsw-alias-label-primary);
      }
      .wft-twisty:hover {
        background: var(--dsw-alias-interactive-bg-hover);
        color: var(--dsw-alias-label-primary);
      }
      .wft-twisty:focus-visible {
        outline: 1.5px solid var(--dsw-alias-brand-primary);
        outline-offset: -1px;
      }
      .wft-twisty-leaf {
        flex: none;
        width: 16px;
        height: 20px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }

      .wft-status-dot {
        width: 7px;
        height: 7px;
        border-radius: 999px;
        flex: none;
      }
      .wft-status-dot[data-state="running"] {
        background: var(--dsw-alias-brand-primary);
        animation: wft-pulse 1.3s ease-in-out infinite;
      }
      .wft-status-dot[data-state="pending"] {
        background: var(--dsw-alias-state-warn-primary);
      }
      .wft-status-dot[data-state="completed"] {
        background: var(--dsw-alias-state-success-primary);
      }

      .wft-title {
        flex: 1;
        min-width: 0;
        margin: 0 6px 0 var(--dsh-sidebar-label-gap);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-size: 14px;
        line-height: 20px;
      }
      .wft-badge-count {
        flex: none;
        font-size: 10px;
        line-height: 16px;
        padding: 0 5px;
        border-radius: 999px;
        background: var(--dsw-alias-bg-layer-2);
        color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
        margin-right: 4px;
      }
      .wft-time {
        flex: none;
        font-size: 10px;
        line-height: 16px;
        color: var(--dsw-alias-label-tertiary, var(--dsw-alias-label-secondary));
        margin-inline-end: -1px;
      }
      .wft-row-actions {
        display: none;
        align-items: center;
        gap: 13px;
        flex: none;
      }
      .wft-row-resting {
        display: inline-flex;
        align-items: center;
        flex: none;
        gap: 6px;
        color: var(--dsw-alias-label-tertiary);
      }
      .wft-subtree-action,
      .wft-row-actions .wft-icon-btn,
      .wft-ws-actions .wft-icon-btn {
        margin: -4px;
        color: var(--dsw-alias-label-tertiary);
        border-radius: var(--dsw-radius-xs);
        background: transparent;
      }
      .wft-subtree-action:hover,
      .wft-row-actions .wft-icon-btn:hover,
      .wft-ws-actions .wft-icon-btn:hover { color: var(--dsw-alias-label-primary); }
      .wft-pin {
        width: 16px;
        height: 20px;
        display: inline-grid;
        place-items: center;
        color: var(--dsw-alias-label-caption);
      }
      .wft-row:is(:hover, [data-menu-open="true"], :has([data-context-menu-trigger][aria-expanded="true"])) .wft-row-actions,
      html[data-input-modality="keyboard"] .wft-row:focus-within .wft-row-actions {
        display: inline-flex;
      }
      .wft-row:is(:hover, [data-menu-open="true"], :has([data-context-menu-trigger][aria-expanded="true"])) .wft-row-resting,
      html[data-input-modality="keyboard"] .wft-row:focus-within .wft-row-resting {
        display: none;
      }

      .wft-empty {
        padding: 18px 12px;
        text-align: center;
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
      }

      .wft-row-badge {
        display: inline-flex;
        align-items: center;
        color: var(--dsw-alias-label-secondary);
        opacity: 0.75;
        margin-left: 2px;
      }

      @keyframes wft-pulse {
        0%, 100% { opacity: 0.45; transform: scale(0.9); }
        50% { opacity: 1; transform: scale(1.1); }
      }
      @keyframes wft-spin-anim {
        from { transform: rotate(0deg); }
        to { transform: rotate(360deg); }
      }
      .wft-spin {
        animation: wft-spin-anim 0.9s linear infinite;
      }
    `

    function buildWorkspaceForest(sessions, edges, archivedFilter) {
      // In 'only' mode, strictly filter to archived sessions (preserving fork hierarchy among archived ones).
      const effectiveSessions = archivedFilter === 'only'
        ? sessions.filter((s) => s.archived)
        : sessions

      const byId = new Map()
      for (const s of effectiveSessions) byId.set(s.id, s)

      const childrenMap = new Map()
      const roots = []

      for (const s of effectiveSessions) {
        const edge = edges[s.id]
        const parentId = edge && edge.parentId ? edge.parentId : null
        if (parentId && parentId !== s.id && byId.has(parentId)) {
          let list = childrenMap.get(parentId)
          if (!list) {
            list = []
            childrenMap.set(parentId, list)
          }
          list.push(s)
        } else {
          roots.push(s)
        }
      }

      // Sort helper: blank first, pinned second, then newest updatedAt/createdAt first.
      const sortNodes = (arr) => {
        arr.sort((a, b) => {
          if (a.blank !== b.blank) return a.blank ? -1 : 1
          if (a.pinned !== b.pinned) return a.pinned ? -1 : 1
          const ta = a.updatedAt || a.createdAt || 0
          const tb = b.updatedAt || b.createdAt || 0
          if (tb !== ta) return tb - ta
          return String(a.id).localeCompare(String(b.id))
        })
      }

      sortNodes(roots)
      for (const list of childrenMap.values()) sortNodes(list)

      // Cycle-safe recursive conversion into tree nodes.
      // archivedFilter === 'default' (hide archived):
      //   - Archived leaf subtrees (no active descendants) are pruned.
      //   - Archived parent with at least one active descendant is kept as a gray placeholder shell (`isArchivedShell: true`).
      // archivedFilter === 'show' (show all): keep everything.
      // archivedFilter === 'only' (archived only): already filtered to archived sessions above.
      const hideArchived = archivedFilter === 'default'
      const visited = new Set()
      function toNode(session, depth) {
        visited.add(session.id)
        const kids = (childrenMap.get(session.id) || []).filter((k) => !visited.has(k.id))
        const childNodes = []
        for (const k of kids) {
          const built = toNode(k, depth + 1)
          if (built) childNodes.push(built)
        }

        const hasActiveDescendant = childNodes.some((c) => !c.session.archived || c.hasActiveDescendant)
        if (hideArchived && session.archived && !hasActiveDescendant) {
          return null
        }

        let descendantCount = childNodes.length
        for (const c of childNodes) descendantCount += c.descendantCount

        const activeSubtreeIds = []
        if (!session.archived && !session.blank) activeSubtreeIds.push(session.id)
        for (const c of childNodes) {
          for (const id of c.activeSubtreeIds) activeSubtreeIds.push(id)
        }

        const edge = edges[session.id] || null
        const isArchivedShell = hideArchived && session.archived && hasActiveDescendant
        return {
          session,
          depth,
          edge,
          children: childNodes,
          descendantCount,
          hasActiveDescendant,
          isArchivedShell,
          activeSubtreeIds,
        }
      }

      const rootNodes = []
      for (const r of roots) {
        if (visited.has(r.id)) continue
        const built = toNode(r, 0)
        if (built) rootNodes.push(built)
      }
      // Any remaining sessions (e.g., broken cycle) become roots.
      for (const s of effectiveSessions) {
        if (!visited.has(s.id)) {
          const built = toNode(s, 0)
          if (built) rootNodes.push(built)
        }
      }
      return rootNodes
    }

    return {
      inject: ['slots', 'locale', 'sessions', 'workspaces', 'uiWorkspace'],
      apply(ctx) {
        // Register locale namespace.
        ctx.effect(() => ctx.locale.register(NS, DICTS), 'session-lineage: locale')

        // Inject stylesheet cleanly.
        ctx.effect(() => {
          const styleEl = document.createElement('style')
          styleEl.dataset.plugin = 'dsh-session-lineage'
          styleEl.textContent = CSS_TEXT
          document.head.appendChild(styleEl)
          return () => { styleEl.remove() }
        }, 'session-lineage: styles')

        // Shared reactive stores (auto-migrate legacy localStorage keys if present).
        const enabledStore = createSimpleStore(Boolean(readJsonStorage(MODE_STORAGE_KEY, false, LEGACY_STORAGE_KEYS.mode)))
        const lineageStore = createSimpleStore({
          version: 2,
          updatedAt: 0,
          lastScanAt: 0,
          scanning: false,
          edges: {},
          seededIds: [],
          loaded: false,
        })
        const expandedNodesStore = createSimpleStore(readJsonStorage(EXPANDED_STORAGE_KEY, {}, LEGACY_STORAGE_KEYS.expanded))
        const expandedWsStore = createSimpleStore(readJsonStorage(WS_EXPANDED_STORAGE_KEY, {}, LEGACY_STORAGE_KEYS.wsExpanded))

        function setEnabled(next) {
          const val = Boolean(next)
          enabledStore.set(val)
          writeJsonStorage(MODE_STORAGE_KEY, val)
        }

        function toggleNodeExpanded(sessionId, defaultVal = true) {
          expandedNodesStore.set((prev) => {
            const curr = Object.prototype.hasOwnProperty.call(prev, sessionId) ? prev[sessionId] : defaultVal
            const next = { ...prev, [sessionId]: !curr }
            writeJsonStorage(EXPANDED_STORAGE_KEY, next)
            return next
          })
        }

        function setAllNodesExpanded(sessionIds, expanded) {
          expandedNodesStore.set((prev) => {
            const next = { ...prev }
            for (const id of sessionIds) next[id] = expanded
            writeJsonStorage(EXPANDED_STORAGE_KEY, next)
            return next
          })
        }

        function toggleWsExpanded(wsKey, defaultVal = true) {
          expandedWsStore.set((prev) => {
            const curr = Object.prototype.hasOwnProperty.call(prev, wsKey) ? prev[wsKey] : defaultVal
            const next = { ...prev, [wsKey]: !curr }
            writeJsonStorage(WS_EXPANDED_STORAGE_KEY, next)
            return next
          })
        }

        // Fetch initial lineage and subscribe to live SSE updates from Host.
        async function fetchLineage() {
          try {
            const res = await fetch(`${API_BASE}/lineage`, { cache: 'no-store' })
            if (!res.ok) return
            const data = await res.json()
            lineageStore.set({ ...data, loaded: true })
          } catch (err) {
            console.warn('[dsh-session-lineage] fetchLineage failed:', err)
          }
        }

        async function rescanLineage() {
          lineageStore.set((prev) => ({ ...prev, scanning: true }))
          try {
            const res = await fetch(`${API_BASE}/rescan?force=1`, { method: 'POST' })
            if (!res.ok) {
              lineageStore.set((prev) => ({ ...prev, scanning: false }))
              return
            }
            const data = await res.json()
            lineageStore.set({ ...data, loaded: true, scanning: false })
          } catch (err) {
            console.warn('[dsh-session-lineage] rescan failed:', err)
            lineageStore.set((prev) => ({ ...prev, scanning: false }))
          }
        }

        async function linkParent(childId, parentId, source = 'manual') {
          try {
            const res = await fetch(`${API_BASE}/link`, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ childId, parentId, source }),
            })
            if (!res.ok) return
            const data = await res.json()
            lineageStore.set({ ...data, loaded: true })
          } catch (err) {
            console.warn('[dsh-session-lineage] linkParent failed:', err)
          }
        }

        ctx.effect(() => {
          void fetchLineage()
          let es = null
          try {
            es = new EventSource(`${API_BASE}/events`)
            es.addEventListener('lineage', (ev) => {
              try {
                const data = JSON.parse(ev.data)
                lineageStore.set({ ...data, loaded: true })
              } catch {}
            })
          } catch {
            // Fallback polling if SSE unavailable.
          }
          return () => {
            if (es) es.close()
          }
        }, 'session-lineage: sse')

        // Helper: Archive one or many sessions safely (fallback to stopActivity when active).
        async function archiveSessionIds(sessionIds) {
          const unique = Array.from(new Set(sessionIds.filter(Boolean)))
          for (const sid of unique) {
            try {
              await ctx.uiWorkspace.archiveSession(sid)
            } catch (err) {
              try {
                await ctx.uiWorkspace.archiveSession(sid, { stopActivity: true })
              } catch (err2) {
                console.warn('[dsh-session-lineage] archiveSession failed for', sid, err2)
              }
            }
          }
        }

        // 1) Low-invasion enhancement in native view: add subtle fork indicator icon on forked rows.
        function RowTrailingForkBadge({ sessionId }) {
          const lineage = useStore(lineageStore)
          React.useSyncExternalStore(
            (fn) => ctx.locale.subscribe(fn),
            () => ctx.locale.getSnapshot(),
          )
          const edge = lineage.edges[sessionId]
          const isChild = Boolean(edge && edge.parentId)
          if (!isChild) return null
          const t = ctx.locale.bind(NS)
          const tip = edge.source === 'prefix-match'
            ? t('inferredTip')
            : edge.source === 'manual'
              ? t('manualTip')
              : t('recordedTip')
          return h('span', { className: 'wft-row-badge', title: tip }, h(IconBranch, { size: 12 }))
        }

        ctx.slots.inject('sidebar.session.row.trailing', () => ctx.slots.register({
          name: 'sidebar.session.row.trailing',
          id: 'session-lineage.badge',
          order: 20,
        }, RowTrailingForkBadge))

        // 2) Register context-menu item on session rows if contextMenus service exists.
        const contextMenus = ctx.get('contextMenus')
        if (contextMenus && typeof contextMenus.register === 'function') {
          ctx.effect(() => contextMenus.register({
            id: 'session-lineage.unlink',
            target: 'session',
            order: 350,
            observe: () => [lineageStore, ctx.locale],
            resolve: ({ sessionId }) => {
              const edge = lineageStore.getSnapshot().edges[sessionId]
              if (!edge || !edge.parentId) return []
              const t = ctx.locale.bind(NS)
              return [{
                id: 'unlink-fork-parent',
                label: t('unlinkParent'),
                run: () => { void linkParent(sessionId, null, 'manual') },
              }]
            },
          }), 'session-lineage: context-menu')
        }

        // 3) Header toggle button rendered via Portal into the native WorkspaceBrowser header actions.
        function HeaderToggleButton() {
          const enabled = useStore(enabledStore)
          const localeSnap = React.useSyncExternalStore(
            (fn) => ctx.locale.subscribe(fn),
            () => ctx.locale.getSnapshot(),
          )
          const t = ctx.locale.bind(NS)
          const title = enabled ? t('toggleTitleDisable') : t('toggleTitleEnable')
          return h('button', {
            type: 'button',
            className: 'wft-header-toggle',
            'data-active': enabled ? 'true' : 'false',
            'data-wft-toggle': 'true',
            title,
            'aria-label': title,
            'aria-pressed': enabled,
            onClick: (e) => {
              e.stopPropagation()
              setEnabled(!enabled)
            },
          }, h(IconSessionTree))
        }

        // 4) Fork Tree Panel rendered via Portal right inside the native WorkspaceBrowser container.
        function ForkTreePanel({
          useWorkspaces, useSessions, useSessionStatus, usePanelInfo,
          useContextMenu, renderFactorySlot, renderSlot,
        }) {
          const enabled = useStore(enabledStore)
          const lineage = useStore(lineageStore)
          const expandedNodes = useStore(expandedNodesStore)
          const expandedWs = useStore(expandedWsStore)

          const contextMenu = typeof useContextMenu === 'function' ? useContextMenu() : null
          const getTriggerProps = contextMenu?.getTriggerProps || (() => ({}))
          const activeContextTarget = React.useSyncExternalStore(
            (fn) => (contextMenus?.active?.subscribe ? contextMenus.active.subscribe(fn) : () => {}),
            () => (contextMenus?.active?.getSnapshot ? contextMenus.active.getSnapshot() : null),
          )

          const localeSnap = React.useSyncExternalStore(
            (fn) => ctx.locale.subscribe(fn),
            () => ctx.locale.getSnapshot(),
          )
          const isZh = (localeSnap.active || localeSnap.id || '').startsWith('zh')
          const t = ctx.locale.bind(NS)

          // Sync archived filter with native Workspace ViewOptionsMenu (`dsh.workspace.view.v5`),
          const lastNativeArchivedRef = React.useRef(
            readJsonStorage('dsh.workspace.view.v5', null)?.archivedFilter || 'default',
          )
          const [archivedFilter, setArchivedFilter] = React.useState(() => lastNativeArchivedRef.current)
          React.useEffect(() => {
            const syncNativeFilter = () => {
              const raw = readJsonStorage('dsh.workspace.view.v5', null)
              if (!raw || typeof raw !== 'object') return
              const next = raw.archivedFilter || 'default'
              if (next !== lastNativeArchivedRef.current) {
                lastNativeArchivedRef.current = next
                setArchivedFilter(next)
              }
            }
            window.addEventListener('storage', syncNativeFilter)
            const onClick = () => { window.setTimeout(syncNativeFilter, 50) }
            document.addEventListener('click', onClick, true)
            return () => {
              window.removeEventListener('storage', syncNativeFilter)
              document.removeEventListener('click', onClick, true)
            }
          }, [])


          function cycleArchivedQuickToggle() {
            const next = archivedFilter === 'default' ? 'show' : 'default'
            lastNativeArchivedRef.current = next
            setArchivedFilter(next)
            const view = readJsonStorage('dsh.workspace.view.v5', null)
            if (view && typeof view === 'object') {
              writeJsonStorage('dsh.workspace.view.v5', { ...view, archivedFilter: next })
            }
          }

          const wsSnap = useWorkspaces((s) => s)
          const sessionList = useSessions((s) => s)
          const statuses = useSessionStatus((s) => s)
          const panelActive = usePanelInfo((info) => info.activePanelId !== null)

          const workspaces = wsSnap?.items || []
          if (!enabled) return null
          const pinnedSet = new Set(wsSnap?.pinnedSessionIds || [])
          const archivedSet = new Set(wsSnap?.archivedSessionIds || [])
          const currentId = panelActive
            ? undefined
            : Object.values(sessionList.byId || {}).find((s) => (s.retainedBy?.mainView ?? 0) > 0)?.id

          // Build grouped sessions per workspace + ungrouped.
          // Keep archived sessions in the raw member list so buildWorkspaceForest can preserve
          // archived parents as gray placeholder shells when they still have active descendants.
          const accounted = new Set()
          const groups = []

          function mapSessionSummary(summary) {
            if (!summary) return null
            if (summary.origin === 'subagent' || summary.origin === 'side') return null
            const isArchived = archivedSet.has(summary.id)
            if (summary.blank && summary.id !== currentId) return null
            const st = statuses?.get ? statuses.get(summary.id) : undefined
            return {
              id: summary.id,
              title: summary.blank ? t('newSession') : (summary.title?.trim() || t('untitled')),
              rawTitle: summary.blank ? '' : (summary.title?.trim() || ''),
              blank: Boolean(summary.blank),
              pinned: pinnedSet.has(summary.id) && !isArchived,
              archived: isArchived,
              running: Boolean(st?.running ?? summary.running),
              pending: Boolean(st?.pendingInteraction),
              completed: Boolean(st?.completed),
              updatedAt: summary.updatedAt || summary.createdAt || 0,
              createdAt: summary.createdAt || 0,
            }
          }

          for (const ws of workspaces) {
            const members = []
            for (const sid of (ws.sessionIds || [])) {
              accounted.add(sid)
              const mapped = mapSessionSummary(sessionList.byId?.[sid])
              if (mapped) members.push(mapped)
            }
            const rawTitle = ws.title || ws.path || ws.workspaceId
            const displayLabel = rawTitle === DEFAULT_WORKSPACE_DIRECTORY ? t('defaultWorkspace') : rawTitle
            groups.push({
              key: ws.workspaceId,
              workspaceId: ws.workspaceId,
              label: displayLabel,
              path: ws.path || '',
              members,
            })
          }

          const stray = []
          for (const sid of (sessionList.ids || [])) {
            if (accounted.has(sid)) continue
            const mapped = mapSessionSummary(sessionList.byId?.[sid])
            if (mapped) stray.push(mapped)
          }
          if (stray.length > 0) {
            groups.push({
              key: '__ungrouped__',
              workspaceId: undefined,
              label: t('ungrouped'),
              path: '',
              members: stray,
            })
          }

          const allParentIds = []

          const renderedGroups = groups.map((group) => {
            const forest = buildWorkspaceForest(group.members, lineage.edges, archivedFilter)
            if (archivedFilter === 'only' && forest.length === 0) return null

            // Collect collapsible ids.
            const collectStats = (nodes) => {
              for (const n of nodes) {
                if (n.children.length > 0) {
                  allParentIds.push(n.session.id)
                  collectStats(n.children)
                }
              }
            }
            collectStats(forest)

            const containsCurrent = group.members.some((m) => m.id === currentId && !m.archived)
            const wsExpanded = Object.prototype.hasOwnProperty.call(expandedWs, group.key) ? expandedWs[group.key] : true
            const wsMenuTarget = group.workspaceId && group.path
              ? { kind: 'workspace', value: { workspaceId: group.workspaceId, path: group.path, displayTitle: group.label } }
              : undefined
            const wsMenuOpen = Boolean(
              group.workspaceId && activeContextTarget?.kind === 'workspace' && activeContextTarget?.value?.workspaceId === group.workspaceId,
            )

            function renderNode(node, ancestorHasNext, isLast) {
              const s = node.session
              const hasChildren = node.children.length > 0
              const isExpanded = Object.prototype.hasOwnProperty.call(expandedNodes, s.id) ? expandedNodes[s.id] : true
              const selected = s.id === currentId && !s.archived
              const isShell = Boolean(node.isArchivedShell)
              const sessionMenuTarget = s.blank ? undefined : { kind: 'session', value: { sessionId: s.id, displayTitle: s.rawTitle } }
              const rowMenuOpen = Boolean(
                activeContextTarget?.kind === 'session' && activeContextTarget?.value?.sessionId === s.id,
              )

              // Build file-tree guide columns ONLY for fork children (depth >= 1),
              // without drawing a tree-root vertical line under the workspace folder itself.
              const guideCols = []
              if (node.depth > 0) {
                for (let i = 0; i < ancestorHasNext.length; i++) {
                  guideCols.push(h('span', {
                    key: `g-${i}`,
                    className: 'wft-guide-col',
                    'data-line': ancestorHasNext[i] ? 'true' : 'false',
                  }))
                }
                guideCols.push(h('span', {
                  key: 'g-self',
                  className: 'wft-guide-col',
                  'data-branch': isLast ? 'last' : 'mid',
                }))
              }

              const indentStyle = {
                paddingInlineStart: `calc(var(--dsh-sidebar-row-padding) - var(--dsh-sidebar-paint-inset) + ${node.depth * 18}px)`,
              }

              const statusState = s.archived
                ? null
                : s.pending
                  ? 'pending'
                  : s.running
                    ? 'running'
                    : s.completed
                      ? 'completed'
                      : null

              const edgeSourceTip = isShell
                ? t('archivedShellTip')
                : node.edge
                  ? (node.edge.source === 'prefix-match'
                      ? t('inferredTip')
                      : node.edge.source === 'manual'
                        ? t('manualTip')
                        : t('recordedTip'))
                  : undefined


              const rowTriggerProps = getTriggerProps(sessionMenuTarget, {
                onKeyDown: (event) => {
                  if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return
                  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
                  event.preventDefault()
                  if (!s.archived) ctx.uiWorkspace.openSession(s.id)
                  else if (hasChildren) toggleNodeExpanded(s.id, true)
                },
              })

              return h('div', { key: s.id, className: 'wft-node-wrap', role: 'treeitem', 'aria-expanded': hasChildren ? isExpanded : undefined, 'aria-selected': selected },
                h('div', {
                  ...rowTriggerProps,
                  className: 'wft-row',
                  tabIndex: 0,
                  'data-selected': selected ? 'true' : 'false',
                  'data-menu-open': rowMenuOpen ? 'true' : 'false',
                  'data-archived': s.archived ? 'true' : 'false',
                  'data-shell': isShell ? 'true' : 'false',
                  'data-wft-session': s.id,
                  style: indentStyle,
                  title: [s.title, edgeSourceTip].filter(Boolean).join('\n'),
                  onClick: () => {
                    if (!s.archived) {
                      ctx.uiWorkspace.openSession(s.id)
                    } else if (hasChildren) {
                      toggleNodeExpanded(s.id, true)
                    }
                  },
                },
                  node.depth > 0 ? h('span', { className: 'wft-guides' }, guideCols) : null,
                  hasChildren
                    ? h('button', {
                        type: 'button',
                        className: 'wft-twisty',
                        'data-expanded': isExpanded ? 'true' : 'false',
                        'aria-label': isExpanded ? t('collapseNode') : t('expandNode'),
                        onClick: (e) => {
                          e.stopPropagation()
                          toggleNodeExpanded(s.id, true)
                        },
                      }, h(IconChevron, { expanded: isExpanded, size: 12 }))
                    : h('span', { className: 'wft-twisty-leaf' },
                        statusState
                          ? h('span', { className: 'wft-status-dot', 'data-state': statusState })
                          : null,
                      ),
                  hasChildren && statusState
                    ? h('span', { className: 'wft-status-dot', 'data-state': statusState })
                    : null,
                  h('span', { className: 'wft-title' }, s.title),
                  isShell
                    ? h('span', { className: 'wft-shell-tag', title: t('archivedShellTip') }, t('archivedShellTag'))
                    : null,
                  !s.blank ? h('span', { className: 'wft-row-resting' },
                    hasChildren && !isExpanded
                      ? h('span', { className: 'wft-badge-count', title: t('forkCount', { n: String(node.descendantCount) }) }, `+${node.descendantCount}`)
                      : null,
                    !isShell ? h('span', { className: 'wft-time' }, formatRelativeTime(s.updatedAt, isZh)) : null,
                    renderSlot('lineage.trailing', { sessionId: s.id }),
                    s.pinned ? h('span', { className: 'wft-pin', role: 'img', 'aria-label': t('pinned'), title: t('pinned') }, h(IconPin, { filled: true })) : null,
                  ) : null,
                  !s.blank
                    ? h('span', { className: 'wft-row-actions', onClick: (e) => e.stopPropagation() },
                        sessionMenuTarget && typeof renderFactorySlot === 'function'
                          ? renderFactorySlot('contextMenu.button', {
                              target: sessionMenuTarget,
                              label: t('moreActions'),
                              className: 'wft-icon-btn',
                            })
                          : null,
                        renderSlot('lineage.actions', sessionMenuTarget.value),
                      )
                    : null,
                ),
                hasChildren && isExpanded
                  ? h('div', { role: 'group' },
                      node.children.map((child, idx) =>
                        renderNode(
                          child,
                          node.depth > 0 ? [...ancestorHasNext, !isLast] : ancestorHasNext,
                          idx === node.children.length - 1,
                        ),
                      ),
                    )
                  : null,
              )
            }

            const wsTriggerProps = getTriggerProps(wsMenuTarget, {
              onKeyDown: (event) => {
                if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return
                if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
                event.preventDefault()
                toggleWsExpanded(group.key, true)
              },
            })

            return h('div', { key: group.key, className: 'wft-group', role: 'treeitem', 'aria-expanded': wsExpanded },
              h('div', {
                ...wsTriggerProps,
                className: 'wft-ws-row',
                tabIndex: 0,
                'data-menu-open': wsMenuOpen ? 'true' : 'false',
                title: group.path || group.label,
                onClick: () => toggleWsExpanded(group.key, true),
              },
                h('span', { className: 'wft-ws-slot wft-ws-folder' },
                  h(IconFolder, { open: wsExpanded, active: containsCurrent }),
                ),
                h('span', { className: 'wft-ws-slot wft-ws-chevron' },
                  h(IconTriangle, { expanded: wsExpanded, size: 12 }),
                ),
                h('span', { className: 'wft-ws-label' }, group.label),
                group.workspaceId
                  ? h('span', { className: 'wft-ws-actions', onClick: (e) => e.stopPropagation() },
                      wsMenuTarget && typeof renderFactorySlot === 'function'
                        ? renderFactorySlot('contextMenu.button', {
                            target: wsMenuTarget,
                            label: t('moreActions'),
                            size: 'row',
                          })
                        : null,
                      h('button', {
                        type: 'button',
                        className: 'wft-icon-btn',
                        title: t('newSession'),
                        'aria-label': t('newSession'),
                        onClick: () => {
                          if (!wsExpanded) toggleWsExpanded(group.key, true)
                          ctx.uiWorkspace.startSession(group.workspaceId)
                        },
                      }, h(IconNewChat, { size: 14 })),
                    )
                  : null,
              ),
              wsExpanded
                ? (forest.length > 0
                    ? h('div', { role: 'group' }, forest.map((rootNode, idx) => renderNode(rootNode, [], idx === forest.length - 1)))
                    : h('div', { className: 'wft-empty' }, t('emptyWorkspace')))
                : null,
            )
          }).filter(Boolean)

          return h('div', { className: 'wft-tree-host', 'data-wft-panel': 'true', 'aria-label': t('modeBadge') },
            h('div', { className: 'wft-subbar', 'data-wft-tools': 'true' },
              h('button', {
                type: 'button',
                className: 'wft-icon-btn',
                title: t('expandAll'),
                'aria-label': t('expandAll'),
                onClick: () => setAllNodesExpanded(allParentIds, true),
              }, h(IconTreeChevrons)),
              h('button', {
                type: 'button',
                className: 'wft-icon-btn',
                title: t('collapseAll'),
                'aria-label': t('collapseAll'),
                onClick: () => setAllNodesExpanded(allParentIds, false),
              }, h(IconTreeChevrons, { inward: true })),
              h('button', {
                type: 'button',
                className: 'wft-icon-btn',
                'data-active': archivedFilter !== 'default' ? 'true' : 'false',
                title: archivedFilter !== 'default' ? t('hideArchived') : t('showArchived'),
                'aria-label': archivedFilter !== 'default' ? t('hideArchived') : t('showArchived'),
                'aria-pressed': archivedFilter !== 'default',
                onClick: cycleArchivedQuickToggle,
              }, archivedFilter !== 'default' ? h(IconArchive, { size: 14 }) : h(IconArchiveOff, { size: 14 })),
              h('button', {
                type: 'button',
                className: 'wft-icon-btn',
                title: lineage.scanning ? t('rescanning') : t('rescan'),
                'aria-label': t('rescan'),
                disabled: lineage.scanning,
                onClick: () => { void rescanLineage() },
              }, h(IconRefresh, { size: 14, spinning: lineage.scanning })),
            ),
            h('div', { className: 'wft-scroll', role: 'tree', 'aria-label': t('modeBadge') },
              !lineage.loaded && renderedGroups.length === 0
                ? h('div', { className: 'wft-empty' }, t('loading'))
                : (renderedGroups.length > 0
                    ? renderedGroups
                    : h('div', { className: 'wft-empty' }, archivedFilter === 'only' ? t('emptyArchived') : t('emptyAll'))),
            ),
          )
        }

        const archiveTargets = createSimpleStore(new Map())
        const confirmation = createSimpleStore(null)

        function ArchiveSubtreeButton({ sessionId, displayTitle }) {
          const ids = useStore(archiveTargets).get(sessionId)
          React.useSyncExternalStore(ctx.locale.subscribe.bind(ctx.locale), () => ctx.locale.getSnapshot())
          if (!ids) return null
          const t = ctx.locale.bind(NS)
          const label = t('archiveSubtree', { n: String(ids.length) })
          return h('button', {
            type: 'button',
            className: 'wft-icon-btn wft-subtree-action',
            'data-wft-archive-subtree': sessionId,
            title: label,
            'aria-label': label,
            onClick: () => confirmation.set({ title: displayTitle || t('untitled'), ids }),
          }, h(IconArchiveTree, { size: 14 }))
        }

        const actionSlot = 'sidebar.workspaces.session.row.action'
        ctx.slots.inject(actionSlot, () => ctx.slots.register({
          name: actionSlot, id: 'session-lineage.archive-subtree', order: 150,
        }, ArchiveSubtreeButton))

        function ArchiveController({ useSessions, useWorkspaces }) {
          const sessions = useSessions(s => s)
          const ws = useWorkspaces(s => s)
          const lineage = useStore(lineageStore)
          React.useEffect(() => {
            const archived = new Set(ws?.archivedSessionIds || [])
            const remaining = new Set(sessions.ids || [])
            const targets = new Map()
            function collect(nodes) {
              for (const node of nodes) {
                const { session, activeSubtreeIds } = node
                if (!session.blank && activeSubtreeIds.length > (session.archived ? 0 : 1)) {
                  targets.set(session.id, activeSubtreeIds)
                }
                collect(node.children)
              }
            }
            function index(ids) {
              const members = []
              for (const id of ids) {
                remaining.delete(id)
                const s = sessions.byId?.[id]
                if (!s || s.blank || s.origin === 'side' || s.origin === 'subagent') continue
                members.push({ ...s, archived: archived.has(id) })
              }
              collect(buildWorkspaceForest(members, lineage.edges, 'default'))
            }
            for (const group of ws?.items || []) index(group.sessionIds || [])
            index(remaining)
            archiveTargets.set(targets)
          }, [sessions, ws, lineage.edges])

          const archiveConfirm = useStore(confirmation)
          const setArchiveConfirm = confirmation.set
          const t = ctx.locale.bind(NS)
          const [archivingBusy, setArchivingBusy] = React.useState(false)
          // Close subtree archive confirmation modal on Escape key.
          React.useEffect(() => {
            if (!archiveConfirm) return
            const onKeyDown = (e) => {
              if (e.key === 'Escape' && !archivingBusy) {
                e.preventDefault()
                setArchiveConfirm(null)
              }
            }
            document.addEventListener('keydown', onKeyDown)
            return () => { document.removeEventListener('keydown', onKeyDown) }
          }, [archiveConfirm, archivingBusy])
          return archiveConfirm
              ? ReactDOM.createPortal(
                  h('div', {
                    className: 'wft-modal-backdrop',
                    'data-wft-archive-modal': 'true',
                    onClick: () => { if (!archivingBusy) setArchiveConfirm(null) },
                  },
                    h('div', {
                      className: 'wft-modal-card',
                      role: 'dialog',
                      'aria-modal': 'true',
                      'aria-labelledby': 'wft-archive-modal-title',
                      onClick: (e) => e.stopPropagation(),
                    },
                      h('h3', { id: 'wft-archive-modal-title', className: 'wft-modal-title' }, t('archiveConfirmTitle')),
                      h('p', { className: 'wft-modal-body' },
                        t('archiveConfirmBody', {
                          title: archiveConfirm.title,
                          n: String(archiveConfirm.ids.length),
                        }),
                      ),
                      h('div', { className: 'wft-modal-actions' },
                        h('button', {
                          type: 'button',
                          className: 'wft-btn',
                          disabled: archivingBusy,
                          onClick: () => setArchiveConfirm(null),
                        }, t('archiveConfirmCancel')),
                        h('button', {
                          type: 'button',
                          className: 'wft-btn wft-btn-danger',
                          disabled: archivingBusy,
                          onClick: async () => {
                            setArchivingBusy(true)
                            try {
                              await archiveSessionIds(archiveConfirm.ids)
                              setArchiveConfirm(null)
                            } finally {
                              setArchivingBusy(false)
                            }
                          },
                        }, archivingBusy
                          ? t('archivingBusy')
                          : t('archiveConfirmOk', { n: String(archiveConfirm.ids.length) })),
                      ),
                    ),
                  ),
                  document.body,
                )
              : null
        }

        // 5) Non-invasive Portal Controller registered in `shell.overlay`:
        // Discovers `[data-sidebar-workspace-header]` and `[data-sidebar-list-area]` from the
        // live native WorkspaceBrowser without shadowing `sidebar.workspaces`.
        // Automatically yields to the native search results list whenever the native header search has text.
        function WorkspaceForkTreeController(props) {
          const enabled = useStore(enabledStore)
          const [nativeSearching, setNativeSearching] = React.useState(false)
          const [targets, setTargets] = React.useState({ headerActions: null, panelHost: null, browserRoot: null, searchInput: null })

          React.useEffect(() => {
            let toggleMount = null
            let panelMount = null
            let currentBrowserRoot = null
            let boundInput = null
            let rafId = 0

            function syncSearchState() {
              const hasQuery = Boolean(boundInput && boundInput.value && boundInput.value.trim() !== '')
              setNativeSearching((prev) => (prev === hasQuery ? prev : hasQuery))
            }

            function bindSearchInput(header) {
              const input = header ? header.querySelector('input') : null
              if (input === boundInput) {
                syncSearchState()
                return
              }
              if (boundInput) {
                boundInput.removeEventListener('input', syncSearchState)
                boundInput.removeEventListener('change', syncSearchState)
              }
              boundInput = input
              if (boundInput) {
                boundInput.addEventListener('input', syncSearchState)
                boundInput.addEventListener('change', syncSearchState)
              }
              syncSearchState()
            }

            function attach() {
              // Fast path: if all mounted anchors remain connected and search input is bound (when present), skip full attach.
              if (
                currentBrowserRoot && currentBrowserRoot.isConnected
                && toggleMount && toggleMount.isConnected
                && panelMount && panelMount.isConnected
                && boundInput && boundInput.isConnected
              ) {
                return
              }

              const header = document.querySelector('[data-sidebar-workspace-header]')
              const listArea = document.querySelector('[data-sidebar-list-area]')
              if (!header || !listArea || !listArea.parentElement) {
                if (currentBrowserRoot) {
                  delete currentBrowserRoot.dataset.wftActive
                  currentBrowserRoot = null
                }
                bindSearchInput(null)
                setTargets((prev) => (prev.headerActions || prev.panelHost ? { headerActions: null, panelHost: null, browserRoot: null, searchInput: null } : prev))
                return
              }
              bindSearchInput(header)
              const browserRoot = listArea.parentElement
              // Find the real headerActions container (the div holding ViewOptionsMenu & Add workspace,
              // NOT the empty WorkspacePickFlow wrapper div at the end of header).
              const headerDivs = Array.from(header.children).filter((el) => el.tagName === 'DIV')
              const actionsContainer = headerDivs.find((el) =>
                el.className.includes('headerActions') || (el.querySelector('button') && !el.querySelector('input')),
              ) || header
              const viewOptionsEl = Array.from(actionsContainer.children).find((el) => el.dataset.wftToggleHost !== 'true') || null
              const insertAnchor = viewOptionsEl ? viewOptionsEl.nextSibling : null

              if (!toggleMount || toggleMount.parentElement !== actionsContainer || toggleMount.previousElementSibling !== viewOptionsEl) {
                if (!toggleMount) {
                  toggleMount = document.createElement('span')
                  toggleMount.dataset.wftToggleHost = 'true'
                  toggleMount.style.display = 'inline-flex'
                  toggleMount.style.alignItems = 'center'
                }
                actionsContainer.insertBefore(toggleMount, insertAnchor)
              }

              if (!panelMount || panelMount.parentElement !== browserRoot) {
                if (panelMount) panelMount.remove()
                panelMount = document.createElement('div')
                panelMount.dataset.wftPanelHost = 'true'
                panelMount.style.display = 'contents'
                browserRoot.insertBefore(panelMount, listArea.nextSibling)
              }

              if (currentBrowserRoot && currentBrowserRoot !== browserRoot) {
                delete currentBrowserRoot.dataset.wftActive
              }
              currentBrowserRoot = browserRoot
              setTargets((prev) => {
                if (prev.headerActions === toggleMount && prev.panelHost === panelMount && prev.browserRoot === browserRoot && prev.searchInput === boundInput) {
                  return prev
                }
                return { headerActions: toggleMount, panelHost: panelMount, browserRoot, searchInput: boundInput }
              })
            }

            function scheduleAttach() {
              if (rafId) return
              rafId = window.requestAnimationFrame(() => {
                rafId = 0
                attach()
              })
            }

            attach()
            // Also listen for clicks on the native search clear button / Escape key that programmatically clears input.value.
            const onHeaderClickOrKey = () => { window.setTimeout(syncSearchState, 0) }
            document.addEventListener('click', onHeaderClickOrKey, true)
            document.addEventListener('keydown', onHeaderClickOrKey, true)

            const observer = new MutationObserver(() => { scheduleAttach() })
            observer.observe(document.body, { childList: true, subtree: true })

            return () => {
              observer.disconnect()
              if (rafId) window.cancelAnimationFrame(rafId)
              document.removeEventListener('click', onHeaderClickOrKey, true)
              document.removeEventListener('keydown', onHeaderClickOrKey, true)
              bindSearchInput(null)
              if (currentBrowserRoot) delete currentBrowserRoot.dataset.wftActive
              if (toggleMount) toggleMount.remove()
              if (panelMount) panelMount.remove()
            }
          }, [])

          const showForkTree = enabled && !nativeSearching

          React.useEffect(() => {
            if (!targets.browserRoot) return
            if (showForkTree) {
              targets.browserRoot.dataset.wftActive = 'true'
            } else {
              delete targets.browserRoot.dataset.wftActive
            }
          }, [showForkTree, targets.browserRoot])

          const portals = [h(ArchiveController, { ...props, key: 'archive' })]
          if (targets.headerActions) {
            portals.push(ReactDOM.createPortal(h(HeaderToggleButton, null), targets.headerActions, 'wft-toggle'))
          }
          if (targets.panelHost && showForkTree) {
            portals.push(ReactDOM.createPortal(
              h(ForkTreePanel, {
                useWorkspaces: props.useWorkspaces,
                useSessions: props.useSessions,
                useSessionStatus: props.useSessionStatus,
                usePanelInfo: props.usePanelInfo,
                useContextMenu: props.useContextMenu,
                renderSlot: props.renderSlot,
                renderFactorySlot: props.renderFactorySlot,
              }),
              targets.panelHost,
              'wft-panel',
            ))
          }
          return portals.length > 0 ? h(React.Fragment, null, ...portals) : null
        }

        const mirrors = {
          'lineage.trailing': 'sidebar.session.row.trailing',
          'lineage.actions': 'sidebar.workspaces.session.row.action',
        }
        function mirror(target, source) {
          const active = new Map()
          function sync() {
            const entries = ctx.slots.entriesOfSlot(source)
            for (const [entry, off] of active) {
              if (!entries.includes(entry)) {
                off()
                active.delete(entry)
              }
            }
            for (const entry of entries) {
              if (active.has(entry)) continue
              if (entry.children) {
                console.warn('[lineage] unsupported entry', entry.options.id)
                continue
              }
              const off = ctx.slots.register({
                name: target, ...entry.options, inject: entry.inject, locale: entry.locale, store: entry.store,
              }, entry.component)
              active.set(entry, off)
            }
          }
          const unsubscribe = ctx.slots.subscribe(source, sync)
          sync()
          return () => {
            unsubscribe()
            for (const off of active.values()) off()
            active.clear()
          }
        }
        ctx.slots.inject('shell.overlay', function* () {
          yield ctx.slots.register({
            name: 'shell.overlay', id: 'dsh-session-lineage.controller', order: 50,
            children: {
              'lineage.trailing': { kind: 'list', scope: 'root', inline: true },
              'lineage.actions': { kind: 'list', scope: 'root' },
            },
          }, WorkspaceForkTreeController)
          for (const [target, source] of Object.entries(mirrors)) yield mirror(target, source)
        })
      },
    }
  },
})
