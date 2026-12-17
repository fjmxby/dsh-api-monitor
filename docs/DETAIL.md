# API balance monitor

**English** | [简体中文](DETAIL.zh-CN.md)

Keeps the balance of the API behind your current model visible without leaving
the conversation.

## What you see

The Session header gains a small pill with a state dot and one figure:

- `¥12.34` for a provider that reports wallet amounts;
- `5h 已用 3%` / `5h Used 3%` for a provider that reports quota windows —
  the percentage is **consumed**, not remaining;
- `↪ ¥12.34` when the current model provider has no balance endpoint and the
  row fell back to another account you hold;
- `—` when the value cannot be read, with the reason in the tooltip.

Click the pill to open the balance section on its own: the right-side Session
panel shows only this section's content, with Context's title still visible to
add with a click. The panel's own toggle shows Context without the balance
section; the two switches are independent, and both appear together only when
both were clicked. While the balance section is alone, the panel's own toggle
(the list icon left of the pill) brings the full Session panel back — Context
and the other sections join the balance section — instead of closing the panel.
With both showing, the same toggle only folds the Context panel away and
leaves the balance-only view open; pressing it again brings Context back.
Clicking Context's title in the solo view brings Context in
beside the balance card; clicking the pill again then hides only the balance
section. When the pill opened the panel alone, a second click retracts the
panel and keeps Context hidden through the closing transition. The section can
also be collapsed, dragged, and reordered like the others:

- **Balance / 额度使用** — total, plus the topped-up and granted split for each
  currency the account holds. Quota-window providers show one bar per window
  (5h / week / month) with the consumed percent and a reset time that carries
  its date (`今天 03:18`, `周一 08:00`, `12-19 19:12`).
- **Spend** — consumed amount today, in the last hour, and over the last seven
  days, with a 24-hour chart and the sampling span it is based on.
- **Tokens** — this session's uncached input, output and cache-hit share, plus
  today's device-wide total with input, output and cache tokens.

`conversation.session.panel.section` exists only in the Chat view; global pages (dsh-context's Context Insights, Plugins, …) and other Conversation views such as Trajectory do not render it at all. To cover those, the plugin also registers a floating copy in the frame-wide `shell.overlay` seat: while the balance switch is on and the Session-panel section is not on screen, a floating card stays on the right instead of the switch being dropped. Global pages make room for it on the right through `html[data-dsh-api-monitor-dock]` (384px); the Collapse control in the card's title bar switches it off. Back on the Chat view the section returns to its place when the Session panel is open; if that panel was closed and the floating card was opened from a view without a panel seat, returning opens the Session panel in solo balance mode. On Trajectory and similar views the pill toggles the floating card directly.

`刷新` re-reads the vendor immediately; otherwise the Host polls once a minute.
When more than one account can be read, a row of tabs under the title switches
between them; the first tab returns to following the current model provider.

## How a figure is obtained

| Provider | Endpoint | Shape |
| --- | --- | --- |
| `opencodego` (OpenCode Zen Go) | `GET https://opencode.ai/zen/go/v1/usage` | quota windows |
| `deepseek` / `deepseek-official` | `GET https://api.deepseek.com/user/balance` | wallets |
| `deepseek-account` | the signed-in DSH account service | wallets |
| a relay declared with `shape: openai-billing` | `{url}/dashboard/billing/subscription` and `/usage` | wallets (total minus used) |
| anything you declare under `providers` | your `url` | wallets or windows |

The provider is chosen from the model the Session in front of you is answering
with — the pill asks the Host which provider that Session resolves to, so
switching models switches the account being watched. A deployment default only
decides when that Session's own provider has no route. When nothing matches, the
row falls back to an account whose credential is actually present and marks the
pill with `↪`.

Keys are resolved per poll through the credential service; they never reach the
browser. The Client half reads one same-origin Host route, so no CORS setting,
proxy, or token in the page is involved. A failure is always shown with its
reason — never as a zero balance.

## Limits worth knowing

- **Spend is measured from balance samples, not from a usage endpoint.** Most
  vendors expose no usage API, so the plugin records what the balance was at
  each poll and adds up the falls. A top-up is not mistaken for negative usage,
  but consumption inside a single poll interval cannot be split further, and
  history starts at the first poll — a fresh install shows a chart after a few
  minutes, not a year of data. The panel states how long it has been sampling.
  History is kept for 14 days.
- **A chart needs at least two samples** and the quota trend needs three; before
  that the panel says history is still accumulating instead of drawing a single
  misleading bar.
- **Today's token total is a best effort.** Live Sessions are folded from their
  in-memory logs; Sessions created today but no longer live are read through the
  session query under a 2.5-second budget, and the panel says when that budget
  ran out. Sessions created before today are not split by day.
- **One row watches one account at a time.** The tab row switches it; pinning a
  provider with `provider:` in the row config overrides the model-following
  default at startup.

## Configuration

Everything the plugin needs is in the row's `config`:

```yaml
- id: dsh-api-monitor
  # Must equal the installed package name and the client module id in client.js.
  name: 'dsh-api-monitor'
  config:
    refreshSeconds: 60      # poll interval, minimum 15
    provider: auto          # or 'deepseek-official', 'deepseek-account', 'opencodego', a custom id
    providers:              # any additional vendor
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
are `windows`, `key`, `label`, `percent`, and `resetsAt`.

`shape: openai-billing` takes the OpenAI legacy billing pair that one-api and
new-api relays answer — `{url}/dashboard/billing/subscription` for the granted
total in USD and `{url}/dashboard/billing/usage` for spend in cents — and shows
the remainder. Those relays ignore the usage endpoint's date range, so the figure
is lifetime spend; `totalField`, `usageField`, `usageInCents: false` and
`currency` override the assumptions when a relay differs.

```yaml
      my-relay:
        label: My relay
        shape: openai-billing
        url: https://relay.example.com/v1
        keyRef: MY_RELAY_API_KEY
```
