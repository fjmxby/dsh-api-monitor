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

The balance section lives in the right-side **Session panel**, beside the
built-in Environment section and dsh-context's Context section. Two switches
share that panel and stay independent: the pill and the panel's own toggle (the
list icon to the left of the pill).

| You are looking at | Click the pill | Click the panel toggle |
| --- | --- | --- |
| Panel closed | Balance alone (solo view) | Context alone |
| Balance alone | Panel retracts; focus stays until the close transition ends, so Context never flashes through | Context joins: the full Session panel (Environment, balance, Context, …) |
| Balance + Context | Balance hides; Context stays | Context folds away; the balance panel stays open |
| Context alone | Balance joins beside Context | Panel closes |

- **Solo view** — only the balance section and the Context title show. Click the
  Context title to expand it beside the balance section (a collapsed Context
  expands too); the other sections come back as well.
- With the balance switch on, the toggle flips Context (solo ↔ both). With the
  balance switch off, it opens and closes the Context-only panel as before.
- A Context section the reader folded by hand comes back expanded when the
  toggle brings it back.
- Closing the panel by any other route (Escape on an overlay panel, switching
  Session) resets the balance switch too; a rapid mixed sequence of pill and
  toggle presses stays in step.
- When the panel shows as an overlay — no room to dock, e.g. a right sidebar is
  open — a click outside it (the pill included) dismisses the panel, so a
  second pill press then simply closes it instead of reopening the panel.
- The **×** pinned to the panel's top-right corner closes the balance section
  and dsh-context's Context section together: the whole Session panel goes
  away, from the balance-only view and from the both-shown view. A docked
  panel is closed through its own toggle; an overlay panel has already
  dismissed itself on the press outside it, so the × only resets the switches.
  The floating copy on global pages keeps its own Collapse control.
  The × sits 40px in from the content's right edge so floating page tools at
  the viewport's corner (e.g. a translation extension's button) cannot cover
  it and swallow the click.

The balance section can also be collapsed, dragged, and reordered like the others:

- **Balance / 额度使用** — total, plus the topped-up and granted split for each
  currency the account holds. Quota-window providers show one bar per window
  (5h / week / month) with the consumed percent and a reset time that carries
  its date (`今天 03:18`, `周一 08:00`, `12-19 19:12`).
- **Spend** — consumed amount today, in the last hour, and over the last seven
  days, with a 24-hour chart and the sampling span it is based on.
- **Tokens** — this session's uncached input, output and cache-hit share, plus
  today's device-wide total with input, output and cache tokens.

The two hourly charts — Spend over the last 24 hours and the rolling window's
used-% over the last 24 hours — draw a full-height rounded gray track behind
every hour; the top of the track is the series peak (the caption names it) and
the single-colour bar in front is that hour's value. Hover a column to see its
hour and amount (e.g. `12-17 11:00 · Used 10%`, `12-17 11:00 · Spend ¥0.40`);
the hovered column gets a dashed rounded outline around its full height (the
same cue as dsh-context's bar chart) that fades in over 160ms; hours without a
sample read "No data yet". The spend chart's value bars rise from the baseline
and fade in once, staggered left to right (`dsh-api-monitor-bar-in`); the
used-% bars do not animate, and both motions are off under
`prefers-reduced-motion`.

`conversation.session.panel.section` exists only in the Chat view; global pages (dsh-context's Context Insights, Plugins, …) and other Conversation views such as Trajectory do not render it at all. To cover those, the plugin also registers a floating copy in the frame-wide `shell.overlay` seat: while the balance switch is on and the Session-panel section is not on screen, a floating card stays on the right instead of the switch being dropped. Global pages make room for it on the right through `html[data-dsh-api-monitor-dock]` (384px); the Collapse control in the card's title bar switches it off. Back on the Chat view the section returns to its place when the Session panel is open; if that panel was closed and the floating card was opened from a view without a panel seat, returning opens the Session panel in solo balance mode. On Trajectory and similar views the pill toggles the floating card directly.

`刷新` re-reads the vendor immediately; otherwise the Host polls once a minute.
When more than one account can be read, a row of tabs under the title switches
between them; the first tab returns to following the current model provider.

## Where the panel lives

The browser half registers into these DSH client seats:

| Seat | What it draws |
| --- | --- |
| `conversation.session.header.utilities` (id `dsh-api-monitor`, order 60) | the pill |
| `conversation.session.panel.section` (id `dsh-api-monitor`, order 5) | the balance section in the Session panel |
| `shell.overlay` (id `dsh-api-monitor-float`, order 50) | the floating copy used while the Session panel is not on screen |
| `sidebar.right.pane.tab` + `sidebarRightTabs` (legacy) | the body of the old right-sidebar tab, so a saved layout still restores |

`conversation.session.panel.section` is only rendered in the Chat view; the
floating copy in `shell.overlay` takes over on global pages (Context Insights,
Plugins, …) and on Conversation views without a panel seat (Trajectory, …).

The browser half is a single `client.js` with no build step. It marks `<html>`
with `data-dsh-api-monitor-open` (balance switch on),
`data-dsh-api-monitor-focus` (solo view — hides the other sections except
dsh-context's title) and `data-dsh-api-monitor-dock` (the floating copy is
showing; global pages use it to reserve 384px on the right). The injected
stylesheet only hides sections; other sections' own expand/collapse state is
left as the reader set it (Context is expanded again only when the panel toggle
brings it back).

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

`keyRef` names an entry in the DSH credential store (`refs:` in
`$DSH_HOME/.credentials.yaml`), not a literal key.

Back to the [English README](../README.md) · [简体中文 README](../README.zh-CN.md) · [Changelog](../CHANGELOG.md) · [MIT License](../LICENSE)
