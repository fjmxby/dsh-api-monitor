# dsh-api-monitor

A [DeepSeek Harness](https://github.com/deepseek-ai) (DSH) bundle that keeps the
balance of the API behind your current model visible in the Session header, so a
conversation never dies because an account quietly ran out.

The Session header gains a small pill with one figure:

- `¥12.34` / `$99.24` for a provider that reports wallet amounts;
- `5h used 3%` for a provider that reports quota windows — the percentage is
  **consumed**, not remaining;
- `↪ ¥12.34` when the account behind the model cannot be read and the row fell
  back to another account you hold;
- `—` when no figure can be read, with the reason in the tooltip.

Click it to open the right-side Session panel in focus mode: only the balance
section is shown, while the Environment and Context sections keep their own
state and are hidden for this view. Click the pill again to retract the panel.
The section also sits in that panel's roll-up list, so it can be collapsed,
dragged, and reordered like the others when the panel is opened normally:

- **Balance** — total plus the topped-up / granted split per currency, or one
  bar per quota window with the consumed percent and a reset time carrying its
  date.
- **Spend** — consumed today, in the last hour and over the last seven days,
  with a 24-hour chart and the sampling span it is based on.
- **Tokens** — this Session's uncached input, output and cache-hit share, plus
  today's device-wide total.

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

The package is not published on npm yet. Its manifest name is
`dsh-api-monitor` (the name this checkout is linked under locally),
so a repository or directory install uses that name; the repository itself is
named `dsh-api-monitor`.

The same specs work through the `plugin_manager` tool's `install_bundle`
action. The row appears as **API balance and usage** / **API 余额与用量** and is
enabled on install.

DSH 0.3 requires the installed package name to equal the manifest `name` (the
client module graph is keyed by package name, and the browser module id in
`client.js` must match it). This machine links the checkout as
`dsh-api-monitor`, so the manifest name, the `dsh.client` module id
and the row `name` all use `dsh-api-monitor`. When installing under
another name, those three must agree.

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

## 中文说明

在会话头部显示**你正在聊的这个模型**所用 API 的余额与用量：钱包类服务商显示金额，
额度窗口类显示“5h 已用 x%”，读不到就显示 `—` 并在提示里写明原因，绝不显示 0。
点胶囊只展开余额这一栏（其他分栏保持原状态，不被拉出来），再点一次把侧面板收回；
面板里可以看充值/赠送拆分、今日与近 7 天消耗、24 小时曲线、额度窗口重置时间，
以及本会话和今日的 token 用量。

安装：`插件 → 添加插件`，填仓库地址（`https://github.com/fjmxby/dsh-api-monitor`）
或本地目录。包还没发 npm；manifest 名是 `dsh-api-monitor`，仓库名叫
`dsh-api-monitor`。
要求 DSH `^0.3.0-rc.2`。DSH 0.3 要求安装名、`package.json` 的 `name`、
`client.js` 里的模块 id 和插件行的 `name` 四者一致；本机以
`dsh-api-monitor` 链接安装，所以这四处都是它。

配置：在插件行的 `config.providers` 里声明你自己的服务商。内置支持
opencodego、DeepSeek 官方 API、DSH 登录账号；其它 one-api / new-api 中转站用
`shape: openai-billing`（读 `hard_limit_usd` 减 `total_usage`），其它自建接口用
`shape: money` 或 `shape: windows` 配 `parse` 映射。`keyRef` 填凭据库里的键名，
不是密钥本身。

限制：消耗是按两次采样的余额差累加出来的，不是服务商的用量接口；历史保留 14 天；
今日 token 统计是尽力而为。

## License

[MIT](LICENSE)
