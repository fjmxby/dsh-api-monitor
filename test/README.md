# Tests

**English** | [简体中文](README.zh-CN.md)

These run in plain Node with no browser, no network, and no React install.

| File | What it proves |
| --- | --- |
| `smoke.mjs` | Vendor response parsing (both shapes), credential-missing handling, provider aliases and the custom-provider mapping, and the ledger's spend / bucket / trend math including the rule that a top-up is not counted as negative usage |
| `client-render.mjs` | The real browser half runs: it mounts the pill and the panel against a Host payload with a minimal React shim, exercises the independent panel switches (the balance section starts hidden; the pill opens it alone; the panel's own toggle does not bring it in; both stay when both were clicked; clicking Context's title joins it without collapsing; in the solo view the panel's own toggle brings Context and the rest of the panel back instead of closing it; in the both view the same toggle only folds Context away and leaves the balance panel open, and a folded Context comes back expanded; closing the solo view keeps Context hidden through the transition; rapid presses keep toggle parity and stale timers cannot leak Context); it also simulates a global page (Context Insights) and a no-seat Conversation view (Trajectory, whose toggle is aria-disabled): an open balance panel turns into the `shell.overlay` floating card there, global pages get `data-dsh-api-monitor-dock`, the card's Collapse control closes it, and back on Chat the session-panel section (or the pill-opened solo panel) returns; it checks the hourly chart has 24 slots with gray peak tracks, value bars inside their track, and hover labels carrying a time and a usage figure, that only the spend bars carry the fade-in animation and its keyframes are injected; it checks the × pinned to the panel's top-right corner closes the balance and Context sections together (docked and overlay), plus the loaded, failed, and empty states |
| `host-live.mjs` | Optional. Runs the real Host pipeline — provider selection, credential resolution through the real credential store, the live vendor request, ledger write — and prints the payload. Needs the credentials this machine already holds, and prints no secret. |

```sh
node test/smoke.mjs
node test/client-render.mjs test/sample-windows.json
node test/client-render.mjs test/sample-money.json
RENDER_LANG=zh node test/client-render.mjs test/sample-money.json   # copy in either language
node test/host-live.mjs auto test/live-payload.json                # optional, real endpoints
```

`sample-*.json` are fabricated payloads. `host-live.mjs` writes a file only when
you pass that second argument — the payload it would write carries real account
figures, so do not commit it.
