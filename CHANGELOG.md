# Changelog

Notable changes to **dsh-api-monitor**. Dates are YYYY-MM-DD.
中文版：[CHANGELOG.zh-CN.md](CHANGELOG.zh-CN.md)

## 1.1.17 — 2026-12-17

- The panel's × is inset 40px further from the content's right edge. Floating
  page tools pinned to the viewport's top-right corner (a translation
  extension's button, for example) could sit on top of the × and swallow the
  click; the × still reads as the header's top-right corner and closes the
  whole panel from the docked and the overlay layout alike.

## 1.1.16 — 2026-12-17

- Hourly charts now draw a dashed rounded outline around the whole column
  under the pointer (the same hover cue dsh-context's bar chart uses), on top
  of the time · usage tooltip.
- The spend chart's value bars rise and fade in once when the chart appears,
  staggered from left to right like dsh-context's bars; the used-% chart's
  bars stay still. Both motions are turned off under `prefers-reduced-motion`.
- The hovered outline fades in over 160ms.

## 1.1.15 — 2026-12-17

- The Session panel now has a × pinned to its top-right corner: one click turns
  the balance section off and closes the whole panel, dsh-context's Context
  section included — from the balance-only view and when both are showing.
- A docked panel is closed through its own toggle; an overlay panel has already
  dismissed itself on the outside press that starts the click, so the × only
  resets the switches. In the balance-only view Context stays hidden through
  the closing transition.
- The floating copy on global pages keeps its existing Collapse control.

## 1.1.14 — 2026-12-17

- Fixed clicking the balance pill a second time doing nothing (the panel stayed
  open) while the Session panel was shown as an overlay — that is, when the
  window has no room to dock it, for example with a right sidebar open. An
  overlay Session panel dismisses itself on the pointerdown that starts a click
  outside it, and the pill is outside; the click then read a closed panel and
  opened it again. It now notices the panel has already closed and simply
  turns the balance switch off.
- With the panel docked, the switches behave as before (in the both view the
  pill only hides the balance section). In overlay mode a pill press on the
  both view closes the panel, as the overlay was already dismissed by that
  press.

## 1.1.13 — 2026-12-17

- Removed a horizontal scrollbar that showed up at the bottom of the narrow
  Session panel once the balance section was on screen. The quota-window rows
  no longer force a minimum width: the window label and used-% are no longer
  fixed widths, the gaps are tighter, and the reset time can drop to its own
  line when the panel is at its 300px minimum (or the copy is longer, as in
  English).
- The panel no longer overflows horizontally at the minimum panel width.

## 1.1.12 — 2026-12-17

- Hourly charts (Spend over the last 24 hours, and the rolling window's used-%
  over the last 24 hours) now draw a full-height rounded gray peak track behind
  every hour, with a single-colour value bar in front; the caption names the
  peak.
- Hovering a column shows that hour's usage (time · amount or used %) in a
  tooltip; hours without a sample read "No data yet".
- Bars are taller (44px) with rounded corners, and value bars stay inside
  their peak track.

## 1.1.11 — 2026-12-17

- With the balance section and Context showing together, the Session panel's
  own toggle now folds only the Context panel away and returns to the
  balance-only view, instead of closing the whole panel.
- A Context section folded by hand comes back expanded when the toggle brings
  it back.

## 1.1.10 — 2026-12-17

- Pressing the Session panel's own toggle (the list icon left of the pill) in
  the balance-only view now brings the full Session panel back — Context and
  the other sections join the balance section — instead of closing the panel.

## 1.1.9 — 2026-12-17

- The balance panel stays visible as a floating card on global pages (Context
  Insights, Plugins, …) and on Conversation views without a Session panel
  (Trajectory, Fleet, …). Global pages reserve 384px for it on the right.
- The pill toggles that floating card where the Session panel toggle is
  disabled; its title-bar Collapse control closes it. Back on the Chat view the
  balance section returns to the Session panel (or opens the panel in the
  balance-only view when the pill opened the float from a view without a
  panel seat).

## 1.1.8 — 2026-12-17

- Hardened the two panel switches for every click order: Session switches reset
  the balance state, rapid mixed pill/toggle presses keep toggle parity, a
  panel reopened while its close transition is finishing starts clean, overlay
  panels closed by Escape are picked up, and stale DOM estimates are corrected.
- Added the click-sequence regression tests in `test/client-render.mjs`.

## 1.1.5 — 2026-12-17

- Recover the panel switch state after Session changes and stale `aria-expanded`
  estimates.

## 1.1.4 — 2026-12-17

- Rapid pill presses are race-safe; Context no longer flashes through while the
  panel closes.

## 1.1.3 — 2026-12-17

- The balance switch and the Context switch are independent: the panel's own
  toggle no longer brings in the balance section, and the pill adds or hides
  only the balance section.

## 1.1.2 — 2026-12-17

- Chinese documentation alongside English; detail pages localized.

## 1.1.1 — 2026-12-17

- The pill opens the Session panel in a focus (balance-only) view; focus mode
  lifts when the panel or the Session changes.

## 1.1.0 — 2026-12-16

- Renamed the plugin to `dsh-api-monitor`.

## 1.0.3 — 2026-12-16

- Updated for DSH 0.3 and moved the details into the right-side Session panel.

## 1.0.0 — 2026-12-04

- First version: a Session-header pill showing the API balance or quota usage.
