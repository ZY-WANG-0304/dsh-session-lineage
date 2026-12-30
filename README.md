<div align="center">

<img src="./icon.svg" alt="Session Lineage" width="72" height="72" />

# Session Lineage

**File-tree fork management for the DeepSeek Harness workspace sidebar.**

Organize forked conversations into collapsible branch trees, recover historical fork relationships automatically, and archive entire exploration subtrees in one click — without replacing the native sidebar.

[![npm version](https://img.shields.io/npm/v/@wzy0304/dsh-session-lineage?style=flat-square&color=2563EB)](https://www.npmjs.com/package/@wzy0304/dsh-session-lineage)
[![DSH compatibility](https://img.shields.io/badge/DSH-%3E%3D0.2.2--rc.3%20%3C0.4.0--0%20%7C%7C%20%3E%3D0.4.0--rc.1%20%3C0.5.0--0-0EA5E9?style=flat-square)](https://github.com/deepseek-ai)
[![License: MIT](https://img.shields.io/badge/License-MIT-10B981?style=flat-square)](./LICENSE)

[English](./README.md) · [简体中文](./README.zh-CN.md)

</div>

---

## Why Session Lineage?

When you fork a DeepSeek Harness session to explore alternative approaches, the native sidebar renders every branch as a flat sibling row. After a few iterations, it becomes hard to tell which conversation branched from which, or to clean up an abandoned exploration tree.

```text
Native flat list                            Session Lineage view
──────────────────────────────────────      ──────────────────────────────────────
📁 acme-web-app                             📁 acme-web-app
  Refactor OAuth2 login & token refresh       ∨ Refactor OAuth2 login & token refresh
  Option A: HttpOnly cookie rotation            ├─ ∨ Option A: HttpOnly cookie rotation
  Add concurrent refresh lock & tests           │    ├─ Add concurrent refresh lock & tests
  Stress-test token expiry edge cases           │    └─ Stress-test token expiry edge cases
  Option B: BFF gateway session store           └─ > Option B: BFF gateway session store  +2
  Debug CI build cache misses                 Debug CI build cache misses
```

**Session Lineage** brings a clean, IDE-style file tree directly into the existing left workspace panel — while leaving the native sidebar, search bar, view options, and every other sidebar plugin completely intact.

---

## Preview

<table>
  <tr>
    <td align="center" width="33%">
      <img src="./docs/assets/lineage-tree-light.png" alt="Session Lineage light theme" width="260" /><br />
      <sub><b>Light Theme · Collapsible Fork Tree</b></sub>
    </td>
    <td align="center" width="33%">
      <img src="./docs/assets/lineage-tree-dark.png" alt="Session Lineage dark theme" width="260" /><br />
      <sub><b>Dark Theme · Automatic Host Tokens</b></sub>
    </td>
    <td align="center" width="33%">
      <img src="./docs/assets/session-context-menu.png" alt="Native context menu and row actions" width="260" /><br />
      <sub><b>Native Context Menu · Pin & Archive</b></sub>
    </td>
  </tr>
</table>

---

## Key Features

| Capability | Description |
| --- | --- |
| **Zero-shadowing sidebar integration** | Never replaces the `sidebar.workspaces` singleton slot. Injects a toggle right beside **View options** and yields automatically whenever you type in the native search bar. |
| **Real-time fork tracking** | Tracks `fork` and, on DSH 0.4, `forkSession`. Records the parent after success and the sequence for exact cuts. Includes rewind children and excludes side conversations and subagents. |
| **Automatic historical inference** | Recovers pre-existing fork trees (including multi-level `A → B → C` chains) via a fast two-pass event-prefix fingerprint scan across `session/end-seed` boundaries, with cycle protection. |
| **Archived parent placeholders** | When an ancestor session is archived while descendant branches are still active, the parent remains as a subtle gray placeholder shell so your tree structure never collapses. |
| **Single & whole-subtree archive** | Keep one-click single-session archive/restore, plus an independent **Archive entire branch subtree** action with a keyboard-accessible (`Esc`) confirmation dialog. |
| **Native menus, icons & themes** | Reuses DSH's native `workspace` & `session` context menus (`...` and right-click), native UI icons, and `--dsw-alias-*` / `--dsh-sidebar-*` tokens so any light/dark or third-party theme works out of the box. |
| **Ordinary forks only** | Focused purely on user-facing session forks; subagent sessions (`origin === 'subagent'`) are automatically excluded. |

---

## Quick Start

### Install via DSH CLI

```bash
dsh plugin --profile <your-profile> add @wzy0304/dsh-session-lineage
```

### Or configure in your profile's `package.json`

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

### Local development

```bash
git clone https://github.com/ZY-WANG-0304/dsh-session-lineage.git
dsh plugin --profile <your-profile> add link:/path/to/dsh-session-lineage
```

---

## Everyday Workflow

1. **Toggle view** — Click the session tree icon (one hollow parent connected to two solid children) beside **View options** in the workspace header to switch between the native list and **Session lineage**.
2. **Navigate & fold** — Click any parent chevron to fold/unfold a branch (`+N` badge shows hidden descendants), or use the centered bar to **Expand all**, **Collapse all**, **Show / Hide archived**, or **Rescan history**.
3. **Act on any row** — Hover a session to access:
   - **`...`** — Full native context menu (Pin, Rename, Fork, Copy Session ID, Open in app, Archive, plus third-party actions)
   - **Pin / Unpin** — Toggle the session pin. Choose **Fork** from the `...` menu.
   - **Archive** — Archive only this session (turns into a gray placeholder if active children remain)
   - **Archive subtree** — Batch-archive this node and all active descendants after confirmation
   - **Detach from parent** — Right-click a child row to promote it back to top level
4. **Search seamlessly** — Start typing in the native top search bar at any time; Session Lineage yields to native full-text search results and returns automatically when cleared.

---

## How Lineage Resolution Works

Session Lineage combines three sources in priority order, persisted per profile under `${DSH_PROFILE_DIR}/.plugin-data/dsh-session-lineage/lineage.json`:

1. **Explicit records** (`runtime-fork` / `manual`) — Captured immediately when a fork runs or when a user detaches/links a branch.
2. **Header lineage** (`header`) — Legacy ordinary forks that still carry `header.parentSession`.
3. **Prefix inference** (`prefix-match`) — A two-pass scanner reads `isSeeded` sessions to locate exact `session/end-seed` boundaries, then fingerprints candidate ancestors using lightweight event metadata (`type | time | id`) — avoiding expensive full-payload hashing and completing incremental rescans in milliseconds.

---

## Architecture & HTTP API

```text
Browser (client.js)                             Host (index.js)
───────────────────                             ───────────────
shell.overlay Portal Controller ── GET/POST ──▶ /api/plugins/dsh-session-lineage/*
  ├─ Header toggle beside View options          ├─ ctx.inject(['sessionController']) fork hook
  ├─ Collapsible file-tree panel                ├─ Two-pass prefix fingerprint inference
  ├─ Native contextMenu & search handoff        ├─ Serialized per-profile lineage.json store
  └─ Live SSE subscription ◀───── EventSource ──└─ Real-time SSE broadcast (/events)
```

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/plugins/dsh-session-lineage/lineage` | Fetch merged lineage edges (explicit + inferred) and scan status |
| `POST` | `/api/plugins/dsh-session-lineage/rescan` | Trigger incremental rescan (`?force=1` for full force rescan) |
| `POST` | `/api/plugins/dsh-session-lineage/link` | Create or detach (`parentId: null`) an explicit parent edge with cycle validation |
| `GET` | `/api/plugins/dsh-session-lineage/events` | Server-Sent Events (`event: lineage`) stream for real-time UI sync |

---

## Compatibility & Notes

- **Supported DSH range**: `>=0.2.2-rc.3 <0.4.0-0 || >=0.4.0-rc.1 <0.5.0-0` (verified end-to-end on `0.2.2-rc.3` and `0.3.0-rc.1`). On `0.4.0-rc.1`, the Web profile was tested for nested forks, restart recovery, history reconstruction without a cache, and tree collapse and expansion.
- **Languages**: English (`en`) and Simplified Chinese (`zh`)
- **Profile isolation**: Lineage cache and explicit overrides are stored inside each profile's `.plugin-data/dsh-session-lineage/` directory; session discovery follows that profile's configured `sessionPersistence` backend.

## License

[MIT](./LICENSE) © [ZY-WANG-0304](https://github.com/ZY-WANG-0304)
