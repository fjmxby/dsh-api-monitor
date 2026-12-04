# Tests

These run in plain Node with no browser, no network, and no React install.

| File | What it proves |
| --- | --- |
| `smoke.mjs` | Vendor response parsing (both shapes), credential-missing handling, provider aliases and the custom-provider mapping, and the ledger's spend / bucket / trend math including the rule that a top-up is not counted as negative usage |
| `client-render.mjs` | The real browser half runs: it mounts the pill and the panel against a Host payload with a minimal React shim, opens the panel through the pill's own click handler, and checks the closed, loaded, failed, and empty states |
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
