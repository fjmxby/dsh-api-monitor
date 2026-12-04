# dsh-api-balance-monitor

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

Click it to open the panel above the composer:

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

Requires DSH `^0.2.2-rc.5` (`engines.dsh`).

```text
Plugins → Add plugin
```

then paste one of:

- `dsh-api-balance-monitor` — the npm package;
- `https://github.com/fjmxby/dsh-api-balance-monitor` — this repository;
- an absolute path to a checkout.

The same specs work through the `plugin_manager` tool's `install_bundle`
action. The row appears as **API balance and usage** / **API 余额与用量** and is
enabled on install.

## Configure

Everything lives in the row's `config`:

```yaml
- id: api-balance-monitor
  name: 'dsh-api-balance-monitor'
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
点开面板可以看充值/赠送拆分、今日与近 7 天消耗、24 小时曲线、额度窗口重置时间，
以及本会话和今日的 token 用量。

安装：`插件 → 添加插件`，填 `dsh-api-balance-monitor`、仓库地址或本地目录。
要求 DSH `^0.2.2-rc.5`。

配置：在插件行的 `config.providers` 里声明你自己的服务商。内置支持
opencodego、DeepSeek 官方 API、DSH 登录账号；其它 one-api / new-api 中转站用
`shape: openai-billing`（读 `hard_limit_usd` 减 `total_usage`），其它自建接口用
`shape: money` 或 `shape: windows` 配 `parse` 映射。`keyRef` 填凭据库里的键名，
不是密钥本身。

限制：消耗是按两次采样的余额差累加出来的，不是服务商的用量接口；历史保留 14 天；
今日 token 统计是尽力而为。

## License

[MIT](LICENSE)
