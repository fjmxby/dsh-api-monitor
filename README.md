# dsh-api-monitor

**English** | [简体中文](README.zh-CN.md)

A [DeepSeek Harness](https://github.com/deepseek-ai) (DSH) bundle that keeps the
balance of the API behind your current model visible in the Session header, so a
conversation never dies because an account quietly ran out.

![The balance panel in the right-side Session panel](docs/screenshot-panel.png)

The Session header gains a small pill with one figure:

- `¥12.34` / `$99.24` for a provider that reports wallet amounts;
- `5h used 3%` for a provider that reports quota windows — the percentage is
  **consumed**, not remaining;
- `↪ ¥12.34` when the account behind the model cannot be read and the row fell
  back to another account you hold;
- `—` when no figure can be read, with the reason in the tooltip.

## Panel controls

The pill and the Session panel's own toggle (the list icon to the left of the
pill) are two independent switches on the same right-side panel.

| You see | Click the pill | Click the toggle |
| --- | --- | --- |
| Panel closed | Balance alone | Context alone |
| Balance alone | Panel retracts; Context never flashes through | Context joins: the full panel (Environment, balance, Context, …) |
| Balance + Context | Balance hides; Context stays | Context folds away; the balance panel stays |
| Context alone | Balance joins | Panel closes |

In the balance-only view the Context title stays visible: click it to expand
Context beside the balance section. Clicking the pill again hides the balance
section, or retracts the panel when the pill opened it alone. A Context section
you folded by hand comes back expanded when the toggle brings it back. The
section also sits in the panel's roll-up list, so it can be collapsed, dragged,
and reordered like the others:

- **Balance** — total plus the topped-up / granted split per currency, or one
  bar per quota window with the consumed percent and a reset time carrying its
  date.
- **Spend** — consumed today, in the last hour and over the last seven days,
  with a 24-hour chart and the sampling span it is based on.
- **Tokens** — this Session's uncached input, output and cache-hit share, plus
  today's device-wide total.

When there is no room to dock the Session panel (a narrow window, a right
sidebar open) it shows as an overlay; clicking outside it — the pill included —
dismisses it, so pressing the pill again simply closes the panel.

A **×** pinned to the panel's top-right corner closes the balance section and
the Context section together — the whole Session panel — whether the balance is
alone or shown beside Context. The floating copy on global pages keeps its own
Collapse control.

The hourly charts (Spend over the last 24 hours, and the rolling window's
used-% over the last 24 hours) draw a gray peak-height track behind every hour
with a single-colour value bar in front. Hover a column to see that hour's
usage; the column under the pointer gets a dashed rounded outline, and hours
without a sample read “No data yet”. The spend chart's bars rise and fade in
once when the chart appears.

While the balance panel is open, switching from the left sidebar to a global page such as dsh-context's **Context Insights** — or to a Conversation view without a Session-panel seat (Trajectory, Fleet, …) — keeps the balance panel on screen as a floating card on the right instead of closing it. Global pages leave room for it on the right, and the Collapse control in the card's title bar closes it at any time; back on the Chat view it returns to its section in the Session panel. Leaving and re-entering the Session from the left navigation keeps the balance panel open if it was open before.

`Refresh` re-reads the vendor immediately; otherwise the Host polls once a
minute. When more than one account can be read, tabs under the title switch
between them, and the first tab returns to following the model.

## How the figure is obtained

The account follows **the model the Session in front of you is answering with**,
read from the Session's own request context; the deployment default only decides
when that Session's provider has no route. Switching models switches the account
being watched.

| Provider | Endpoint | Shape |
| --- | --- | --- |
| `opencodego` (OpenCode Zen Go) | `GET https://opencode.ai/zen/go/v1/usage` | quota windows |
| `deepseek` / `deepseek-official` | `GET https://api.deepseek.com/user/balance` | wallets |
| `deepseek-account` | the signed-in DSH account service | wallets |
| a relay declared with `shape: openai-billing` | `{url}/dashboard/billing/subscription` and `/usage` | wallets (total minus used) |
| anything you declare under `providers` | your `url` | wallets or windows |

Keys are resolved per poll through the DSH credential service and never reach
the browser. The Client half reads one same-origin Host route, so no CORS
setting, proxy, or token in the page is involved. A failure is always shown with
its reason — never as a zero balance.

## Install

Requires DSH `^0.3.0-rc.2` (`engines.dsh`).

```text
Plugins → Add plugin
```

then paste one of:

- `https://github.com/fjmxby/dsh-api-monitor` — this repository;
- an absolute path to a checkout.

The package is not published on npm yet. Its manifest name is `dsh-api-monitor`
— the same as the repository, the client module id, and the plugin row name —
so a GitHub or directory install uses that name.

The same specs work through the `plugin_manager` tool's `install_bundle`
action. The row appears as **API balance and usage** / **API 余额与用量** and is
enabled on install.

DSH 0.3 keys the client-module graph by package name: `package.json` `name`,
the browser module id in `client.js`, and the plugin row `name` must all agree.
This checkout uses `dsh-api-monitor` in all those places. If you fork it under a
different name, change them together.

## Configure

Everything lives in the row's `config`:

```yaml
- id: dsh-api-monitor
  name: 'dsh-api-monitor'
  config:
    refreshSeconds: 60   # poll interval, minimum 15
    provider: auto       # or 'deepseek-official', 'deepseek-account', 'opencodego', a custom id
    providers:           # any additional vendor
      my-relay:
        label: My relay
        shape: money
        url: https://relay.example.com/v1/balance
        keyRef: MY_RELAY_API_KEY
        parse:
          wallets: data.wallets
          total: total
          granted: granted
          toppedUp: topped_up
          currency: currency
```

`parse` paths are dotted and fall back to the DeepSeek field names, so an
endpoint that already speaks `balance_infos` needs only `url` and `keyRef`.
`shape: windows` reads a percent-per-window response instead; its `parse` keys
are `windows`, `key`, `label`, `percent` and `resetsAt`.

`shape: openai-billing` reads the OpenAI legacy billing pair that one-api and
new-api relays answer — `{url}/dashboard/billing/subscription` for the granted
total in USD and `{url}/dashboard/billing/usage` for spend in cents — and shows
the remainder. Those relays ignore the usage endpoint's date range, so the figure
is lifetime spend. `totalField`, `usageField`, `usageInCents: false` and
`currency` override the assumptions when a relay differs.

```yaml
      my-relay:
        label: My relay
        shape: openai-billing
        url: https://relay.example.com/v1
        keyRef: MY_RELAY_API_KEY
```

`keyRef` names an entry in the DSH credential store (`refs:` in
`$DSH_HOME/.credentials.yaml`), not a literal key.

## Limits worth knowing

- **Spend is measured from balance samples, not from a usage endpoint.** Most
  vendors expose no usage API, so the plugin records the balance at each poll and
  adds up the falls. A top-up is not mistaken for negative usage, but consumption
  inside a single poll interval cannot be split further, and history starts at the
  first poll. History is kept for 14 days; a chart needs at least two samples.
- **Today's token total is best effort.** Live Sessions are folded from their
  in-memory logs; Sessions created today but no longer live are read through the
  session query under a 2.5-second budget, and the panel says when that budget ran
  out.
- **One row watches one account at a time.** The tab row switches it; `provider:`
  in the row config pins a different account at startup.
- Two DSH instances sharing one `$DSH_HOME` write the same sample ledger, and the
  last writer wins; samples taken by the other instance can be lost.

## Development

No dependencies, no build step. The tests run in plain Node and cover vendor
parsing, credential handling, the ledger's spend math, and the real browser half
against a minimal React shim:

```sh
npm test
# or individually
node test/smoke.mjs
node test/client-render.mjs test/sample-windows.json
node test/client-render.mjs test/sample-money.json
```

`node test/host-live.mjs auto` runs the whole Host pipeline against the real
endpoints using this machine's credentials — optional, and it only prints the
payload, never a secret. See [`test/README.md`](test/README.md).

## Publish to GitHub

The plugin lives at **https://github.com/fjmxby/dsh-api-monitor** (this
checkout's `main` tracks `origin/main`, and the release is tagged `v1.1.17`).
To publish your own copy or a fork:

1. Create an **empty** repository named `dsh-api-monitor` on GitHub (no README,
   `.gitignore` or license, so the first push does not conflict).
2. Add it as the remote and push:

   ```sh
   git remote add origin https://github.com/<your-account>/dsh-api-monitor.git
   git push -u origin main
   ```

   GitHub Desktop can do the same without a terminal: *Add* → *Add Existing
   Repository* for this folder, then *Publish repository* (untick “Keep this
   code private” for a public plugin).
3. Optional release tag:

   ```sh
   git tag v1.1.17
   git push origin v1.1.17
   ```

On every push to `main` (and on pull requests) the GitHub Actions workflow in
[`.github/workflows/test.yml`](.github/workflows/test.yml) runs `npm test` on
Node 22. Once the repository is public, the plugin installs straight from it:
**Plugins → Add plugin** and paste the repository URL.

The package is **not** published to npm; `npm publish` is only needed if you
decide to publish it later (log in first, bump the version, then run it from
this folder). Never commit credentials: `node_modules`, `test/live-payload.json`
and log files are already ignored by `.gitignore`.

## 中文

完整中文文档：[README.zh-CN.md](README.zh-CN.md)。面板与全部配置项的详细说明见
[docs/DETAIL.zh-CN.md](docs/DETAIL.zh-CN.md)。

## Detailed reference

[docs/DETAIL.md](docs/DETAIL.md) covers the panel, provider resolution, limits,
and every configuration field in more depth. A Chinese version is at
[docs/DETAIL.zh-CN.md](docs/DETAIL.zh-CN.md). See
[CHANGELOG.md](CHANGELOG.md) for the version history and
[test/README.md](test/README.md) for what the tests cover.

## License

[MIT](LICENSE)
