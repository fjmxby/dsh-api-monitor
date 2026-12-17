/**
 * Renders the browser half in Node against a real Host payload.
 *
 * There is no browser in this session, so this harness supplies the minimum
 * React surface the plugin uses (createElement, useState, useEffect,
 * useCallback), stubs the page globals, and runs the actual components. It
 * catches crashes, undefined references, and malformed trees — it does not
 * validate pixels.
 *
 * Assertions are language-neutral on purpose (the plugin ships a zh and an en
 * dictionary; set RENDER_LANG to render either).
 */
import { readFileSync } from 'node:fs'

const payload = JSON.parse(readFileSync(process.argv[2], 'utf8'))
const lang = process.env.RENDER_LANG || 'en'

let panelOpen = false
let toggleClicks = 0
let scrolled = false
let sectionCollapsed = false
let sectionClicks = 0
let detailOpenActive = false
let detailFocusActive = false
let detailDockActive = false
let focusStyles = 0
let styleSheetText = ''
let contextExpanded = true
const clickHandlers = []
// The × this plugin pins to the Session panel's top-right corner.
const closeButtons = []
// What the main area shows: the Chat view (Session panel seat available), a
// global page (Context Insights / Plugins — no Session header), or another
// Conversation view (trajectory … — its toggle is disabled).
let view = 'chat'

const panelToggleNode = {
  id: 'dsh-session-panel-toggle-s1',
  getAttribute(name) {
    if (name === 'aria-expanded') return String(view === 'chat' ? panelOpen : false)
    if (name === 'aria-disabled') return view === 'trajectory' ? 'true' : null
    return null
  },
  closest(selector) {
    return selector === '[id^="dsh-session-panel-toggle-"]' ? panelToggleNode : null
  },
  click() {
    toggleClicks += 1
    panelOpen = !panelOpen
  },
}
const sectionCollapseButton = {
  getAttribute(name) {
    return name === 'aria-expanded' ? String(!sectionCollapsed) : null
  },
  click() {
    sectionClicks += 1
    sectionCollapsed = !sectionCollapsed
  },
}
const contextSection = {
  getAttribute(name) {
    return name === 'data-session-panel-section' ? 'dsh-context' : null
  },
}
const contextCollapseButton = {
  getAttribute(name) {
    return name === 'aria-expanded' ? String(contextExpanded) : null
  },
  click() {
    contextExpanded = !contextExpanded
  },
  closest(selector) {
    if (selector === '[data-section-collapse]') return contextCollapseButton
    if (selector === '[data-session-panel-section]') return contextSection
    return null
  },
}
const sectionNode = {
  querySelector(selector) {
    return selector === '[data-section-collapse]' ? sectionCollapseButton : null
  },
  scrollIntoView() {
    scrolled = true
  },
}
const panelNode = {
  clientWidth: 318,
  getBoundingClientRect() {
    return { top: 12, left: 1500, right: 1830, bottom: 900, width: 330, height: 888 }
  },
}
globalThis.document = {
  documentElement: {
    lang,
    setAttribute(name) {
      if (name === 'data-dsh-api-monitor-open') detailOpenActive = true
      if (name === 'data-dsh-api-monitor-focus') detailFocusActive = true
      if (name === 'data-dsh-api-monitor-dock') detailDockActive = true
    },
    removeAttribute(name) {
      if (name === 'data-dsh-api-monitor-open') detailOpenActive = false
      if (name === 'data-dsh-api-monitor-focus') detailFocusActive = false
      if (name === 'data-dsh-api-monitor-dock') detailDockActive = false
    },
  },
  head: {
    appendChild(node) {
      focusStyles += 1
      styleSheetText += String(node?.textContent ?? '')
    },
  },
  visibilityState: 'visible',
  body: {
    appendChild(node) {
      closeButtons.push(node)
      node.isConnected = true
    },
  },
  addEventListener(type, handler, capture) {
    if (type === 'click' && capture === true) clickHandlers.push(handler)
  },
  removeEventListener(type, handler) {
    const index = clickHandlers.indexOf(handler)
    if (index >= 0) clickHandlers.splice(index, 1)
  },
  createElement(tag) {
    if (tag === 'button') {
      const attrs = {}
      const handlers = {}
      const node = {
        tagName: 'BUTTON',
        type: '',
        title: '',
        innerHTML: '',
        textContent: '',
        style: {},
        isConnected: false,
        setAttribute(name, value) {
          attrs[name] = String(value)
        },
        getAttribute(name) {
          return name in attrs ? attrs[name] : null
        },
        addEventListener(type, handler) {
          ;(handlers[type] = handlers[type] || []).push(handler)
        },
        click() {
          for (const handler of handlers.click || []) handler({ target: node })
        },
        remove() {
          node.isConnected = false
        },
      }
      return node
    }
    return {
      tagName: tag,
      textContent: '',
      isConnected: true,
      remove() {
        focusStyles = 0
      },
    }
  },
  getElementById(id) {
    return view === 'chat' && id === 'dsh-session-panel-toggle-s1' ? panelToggleNode : null
  },
  querySelector(selector) {
    if (selector === '[data-session-panel]') return view === 'chat' && panelOpen ? panelNode : null
    if (selector === '[data-session-panel-section="dsh-api-monitor"]') return view === 'chat' && panelOpen ? sectionNode : null
    if (selector === '[data-session-panel-section="dsh-context"] [data-section-collapse]') {
      return view === 'chat' && panelOpen ? contextCollapseButton : null
    }
    if (selector === '[id^="dsh-session-panel-toggle-"]') return view === 'global' ? null : panelToggleNode
    return null
  },
}

function dispatchClick(target) {
  const event = {
    target,
    defaultPrevented: false,
    preventDefault() {
      this.defaultPrevented = true
    },
    stopPropagation() {},
    stopImmediatePropagation() {},
  }
  for (const handler of [...clickHandlers]) handler(event)
  // React's own section-header handler runs after our capture listener when
  // the latter did not cancel the click.
  if (target === contextCollapseButton && !event.defaultPrevented) contextExpanded = !contextExpanded
  return event
}

function userClickPanelToggle() {
  // In the app the document-level capture listener runs before React's click
  // handler; mirror that order so the open-panel estimate stays in step.
  const event = dispatchClick(panelToggleNode)
  // A capture listener that takes over the click (the solo-view toggle) keeps
  // the panel's own React handler from running.
  if (!event.defaultPrevented) panelToggleNode.click()
}
globalThis.window = { __ModuleLoader__: { load() {} } }

let routeCalls = 0
let routePayload = payload
globalThis.fetch = async () => {
  routeCalls += 1
  return { ok: true, status: 200, async json() { return routePayload } }
}

const hooks = { index: 0, slots: [] }
function resetHooks() {
  hooks.index = 0
  hooks.slots = []
}
const React = {
  createElement(type, props, ...children) {
    const merged = { ...(props ?? {}) }
    if (children.length > 0) merged.children = children.length === 1 ? children[0] : children
    return { type, props: merged }
  },
  useState(initial) {
    const index = hooks.index
    hooks.index += 1
    if (!(index in hooks.slots)) hooks.slots[index] = typeof initial === 'function' ? initial() : initial
    return [hooks.slots[index], (value) => { hooks.slots[index] = value }]
  },
  useEffect(effect) {
    const index = hooks.index
    hooks.index += 1
    if (index in hooks.slots) return
    hooks.slots[index] = true
    const cleanup = effect()
    if (typeof cleanup === 'function') cleanup()
  },
  useCallback(callback) {
    hooks.index += 1
    return callback
  },
}

let plugin
globalThis.window.__ModuleLoader__.load = (spec) => {
  plugin = spec.factory((name) => {
    if (name === 'react') return React
    throw new Error(`unexpected module: ${name}`)
  })
}
await import('../client.js')
if (plugin === undefined) throw new Error('client module did not register')

const registered = new Map()
const sidebarTabs = []
let sidebarOpened
const sidebarRightTabs = {
  register(definition) {
    sidebarTabs.push(definition)
    return () => {}
  },
}
const sidebarRight = {
  openTab(kind, options) {
    sidebarOpened = { kind, options }
  },
}
const ctx = {
  get(name) {
    if (name === 'sidebarRightTabs') return sidebarRightTabs
    if (name === 'sidebarRight') return sidebarRight
    return undefined
  },
  effect(callback) {
    return callback()
  },
  slots: {
    inject(owner, declare) {
      declare()
    },
    register(options, component) {
      registered.set(options.name, { options, component })
    },
  },
}
plugin.apply(ctx)
if (registered.size !== 4) throw new Error(`expected 4 slot registrations, got ${registered.size}`)
const sectionRegistration = registered.get('conversation.session.panel.section')
if (sectionRegistration === undefined) throw new Error('the Session-panel section was not registered')
if (sectionRegistration.options.id !== 'dsh-api-monitor') throw new Error('unexpected section id')
if (typeof sectionRegistration.options.label !== 'function' || sectionRegistration.options.label().length === 0) {
  throw new Error('the Session-panel section has no label')
}
if (registered.get('sidebar.right.pane.tab') === undefined) {
  throw new Error('the legacy right-sidebar tab body was not registered')
}
const floatRegistration = registered.get('shell.overlay')
if (floatRegistration === undefined) throw new Error('the floating panel seat was not registered')
if (sidebarTabs.length !== 1 || sidebarTabs[0].kind !== 'api-balance-monitor') {
  throw new Error('the legacy right-sidebar tab type was not registered')
}

await new Promise((resolve) => setTimeout(resolve, 60))
if (routeCalls === 0) throw new Error('the plugin did not poll the Host route')

const HeaderPill = registered.get('conversation.session.header.utilities').component
const DetailPanel = sectionRegistration.component
const FloatPanel = floatRegistration.component

function expand(node) {
  let current = node
  let guard = 0
  while (
    current !== null &&
    typeof current === 'object' &&
    !Array.isArray(current) &&
    typeof current.type === 'function' &&
    guard < 10
  ) {
    resetHooks()
    current = current.type(current.props)
    guard += 1
  }
  return current
}

function collectText(node, out = []) {
  const tree = expand(node)
  if (tree === null || tree === undefined || tree === false || tree === true) return out
  if (typeof tree === 'string' || typeof tree === 'number') {
    out.push(String(tree))
    return out
  }
  if (Array.isArray(tree)) {
    for (const child of tree) collectText(child, out)
    return out
  }
  if (typeof tree === 'object' && tree.props?.children !== undefined) collectText(tree.props.children, out)
  return out
}

function find(tree, predicate, out = []) {
  const node = expand(tree)
  if (node === null || typeof node !== 'object') return out
  if (Array.isArray(node)) {
    for (const child of node) find(child, predicate, out)
    return out
  }
  if (predicate(node)) out.push(node)
  if (node.props?.children !== undefined) find(node.props.children, predicate, out)
  return out
}

function render(component, props) {
  resetHooks()
  return expand(component(props))
}

const t = (key) => key
const sessionTokens = () => ({ uncachedInputTokens: 1200, outputTokens: 300, cacheReadTokens: 800, cacheWriteTokens: 0 })
const buttonsOf = (tree) => find(tree, (node) => node.type === 'button')

// ---- 1) the pill, with real data
const pill = render(HeaderPill, { t, sessionId: 's1' })
const pillText = collectText(pill).join('')
console.log(`[${lang}] pill text :`, JSON.stringify(pillText))
console.log(`[${lang}] pill title:`, JSON.stringify(pill.props.title))
if (pill.props.type !== 'button') throw new Error('the pill root is not a button')
if (pillText.trim().length === 0) throw new Error('pill rendered no text')
if (typeof pill.props.title !== 'string' || pill.props.title.length === 0) throw new Error('pill has no tooltip')

// ---- 2) a closed panel: the pill opens the balance section alone
if (detailOpenActive || detailFocusActive) throw new Error('the balance section must start hidden until its pill is clicked')
if (focusStyles !== 1) throw new Error('the section-visibility stylesheet was not installed')
pill.props.onClick()
await new Promise((resolve) => setTimeout(resolve, 150))
if (toggleClicks !== 1) throw new Error('the pill click did not open the Session panel')
if (!scrolled) throw new Error('the pill click did not reveal the balance section')
if (!detailOpenActive || !detailFocusActive) throw new Error('the pill did not enter its solo view')
if (sectionClicks !== 0) throw new Error('opening the pill changed another section')
console.log(`[${lang}] pill opens the balance section alone: ok`)

// ---- 2b) closing keeps focus through the panel transition, so Context does not flash
pill.props.onClick()
if (panelOpen || toggleClicks !== 2) throw new Error('the second pill click did not retract the Session panel')
if (detailOpenActive) throw new Error('the retracted panel left the balance section switched on')
if (!detailFocusActive) throw new Error('focus mode lifted before the panel close transition finished')
await new Promise((resolve) => setTimeout(resolve, 550))
if (detailFocusActive) throw new Error('focus mode outlived the retracted panel')
if (focusStyles !== 1) throw new Error('the visibility stylesheet was removed with focus mode')
console.log(`[${lang}] pill retracts without flashing the Context card: ok`)

// ---- 2b2) an overlay panel that dismissed itself on the pill's pointerdown stays closed
pill.props.onClick()
await new Promise((resolve) => setTimeout(resolve, 150))
if (!panelOpen || !detailOpenActive || !detailFocusActive) throw new Error('solo view did not open for the overlay-dismiss test')
await new Promise((resolve) => setTimeout(resolve, 400))
panelOpen = false // an overlay Session panel closes on the outside pointerdown before the click lands
const togglesBeforeDismiss = toggleClicks
pill.props.onClick()
if (panelOpen) throw new Error('the pill reopened the overlay that had already dismissed itself')
if (detailOpenActive || detailFocusActive) throw new Error('the dismissed overlay left the balance switch on')
if (toggleClicks !== togglesBeforeDismiss) throw new Error('the pill clicked the toggle after the overlay had already closed')
console.log(`[${lang}] pill closes an overlay panel that dismissed itself: ok`)

// ---- 2b3) the × pinned to the panel's top-right corner closes the balance and Context together
if (closeButtons.length !== 1) throw new Error(`expected one panel × button, got ${closeButtons.length}`)
const panelCloseButton = closeButtons[0]
if (!panelCloseButton.getAttribute('aria-label')) throw new Error('the panel × has no accessible label')
if (panelCloseButton.style.display !== 'none') throw new Error('the × is visible while the panel is closed')
userClickPanelToggle() // Context alone
pill.props.onClick() // add the balance section → both show
await new Promise((resolve) => setTimeout(resolve, 150))
if (!panelOpen || !detailOpenActive || detailFocusActive) throw new Error('both views did not open for the × test')
if (panelCloseButton.style.display !== 'inline-flex') throw new Error('the × is not shown on the open panel')
if (panelCloseButton.style.top !== '18px' || panelCloseButton.style.left !== '1788px') {
  throw new Error(`the × is not pinned to the panel's top-right corner: ${panelCloseButton.style.top} ${panelCloseButton.style.left}`)
}
const togglesBeforeClose = toggleClicks
panelCloseButton.click()
if (panelOpen) throw new Error('the × did not close the panel')
if (detailOpenActive || detailFocusActive) throw new Error('the × left the balance switch on')
if (toggleClicks !== togglesBeforeClose + 1) throw new Error('the × did not press the panel toggle once to close the docked panel')
if (panelCloseButton.style.display !== 'none') throw new Error('the × stayed visible after the panel closed')
// Solo view: the × closes the panel and keeps Context hidden through the close transition.
pill.props.onClick()
await new Promise((resolve) => setTimeout(resolve, 150))
if (!panelOpen || !detailFocusActive) throw new Error('solo view did not open for the × test')
panelCloseButton.click()
if (panelOpen || detailOpenActive) throw new Error('the × did not close the solo panel')
if (!detailFocusActive) throw new Error('the × lifted focus before the panel finished closing')
await new Promise((resolve) => setTimeout(resolve, 550))
if (detailFocusActive) throw new Error('focus outlived the closed panel after the ×')
console.log(`[${lang}] × closes the balance and Context panel together: ok`)

// ---- 2c) the panel's own toggle shows Context alone; the pill adds ours; the pill again hides only ours
userClickPanelToggle()
if (!panelOpen) throw new Error('the panel toggle did not open the panel')
if (detailOpenActive) throw new Error('opening the panel by itself showed the balance section before its pill was clicked')
pill.props.onClick()
if (!detailOpenActive) throw new Error('the pill did not add the balance section to the open panel')
if (detailFocusActive) throw new Error('adding balance to a Context-open panel hid Context')
if (!panelOpen) throw new Error('adding the balance section closed the open panel')
pill.props.onClick()
if (detailOpenActive) throw new Error('the pill did not hide the balance section')
if (!panelOpen) throw new Error('turning the balance section off closed the panel opened for Context')
console.log(`[${lang}] two independent switches share one panel: ok`)

// ---- 2d) in the solo view, clicking Context's title brings Context in beside ours
userClickPanelToggle()
if (panelOpen) throw new Error('the test could not close the panel again')
pill.props.onClick()
await new Promise((resolve) => setTimeout(resolve, 150))
if (!detailOpenActive || !detailFocusActive || !panelOpen) throw new Error('solo view did not reopen for the Context click test')
const contextClick = dispatchClick(contextCollapseButton)
if (detailFocusActive) throw new Error('clicking Context in the solo view did not leave focus mode')
if (!contextClick.defaultPrevented) throw new Error('an expanded Context collapsed instead of joining the balance section')
if (!contextExpanded) throw new Error('Context was collapsed by the click that opened it')
await new Promise((resolve) => setTimeout(resolve, 400))
if (!detailOpenActive) throw new Error('the balance section vanished when Context joined')
pill.props.onClick()
if (detailOpenActive || !panelOpen) throw new Error('with both open, the pill should hide only the balance section')
console.log(`[${lang}] Context header opens both without collapsing: ok`)

// ---- 2e) rapid presses: toggle parity holds and stale close timers cannot leak Context
userClickPanelToggle()
if (panelOpen) throw new Error('the test could not close the panel before the rapid-press checks')
for (let i = 0; i < 4; i += 1) pill.props.onClick()
if (panelOpen) throw new Error('four rapid pill presses should end with the panel closed')
if (detailOpenActive) throw new Error('four rapid pill presses left the balance section switched on')
if (!detailFocusActive) throw new Error('focus mode lifted before the rapid close transition finished')
await new Promise((resolve) => setTimeout(resolve, 600))
if (detailFocusActive) throw new Error('focus mode outlived the rapid close transition')
for (let i = 0; i < 3; i += 1) pill.props.onClick()
if (!panelOpen) throw new Error('three rapid pill presses should end with the panel open')
if (!detailOpenActive || !detailFocusActive) throw new Error('three rapid pill presses should land in the solo view')
await new Promise((resolve) => setTimeout(resolve, 600))
if (!detailFocusActive) throw new Error('a stale close timer lifted focus after a rapid reopen')
pill.props.onClick()
await new Promise((resolve) => setTimeout(resolve, 600))
if (panelOpen || detailOpenActive || detailFocusActive) throw new Error('the rapid-press sequence did not finish in the closed state')
console.log(`[${lang}] rapid presses keep toggling in parity and never leak Context: ok`)

// ---- 2f) solo → Context title when Context was collapsed → expands and joins
pill.props.onClick()
await new Promise((resolve) => setTimeout(resolve, 150))
if (!panelOpen || !detailOpenActive || !detailFocusActive) throw new Error('solo view did not open for the collapsed-Context test')
contextExpanded = false
dispatchClick(contextCollapseButton)
if (detailFocusActive) throw new Error('clicking a collapsed Context title did not leave focus mode')
if (!contextExpanded) throw new Error('the collapsed Context title did not expand')
if (!detailOpenActive) throw new Error('the balance section vanished when Context expanded')
console.log(`[${lang}] collapsed Context joins the solo balance view: ok`)
userClickPanelToggle()
await new Promise((resolve) => setTimeout(resolve, 500))

// ---- 2g) our own header collapses the section; the pill re-expands rather than closing
pill.props.onClick()
await new Promise((resolve) => setTimeout(resolve, 150))
sectionCollapsed = true
const beforeReopenClicks = sectionClicks
pill.props.onClick()
// The panel mounts a tick after the click handler, then the section is expanded.
await new Promise((resolve) => setTimeout(resolve, 60))
if (sectionCollapsed) throw new Error('the pill did not re-expand our collapsed section')
if (!panelOpen || !detailOpenActive || !detailFocusActive) throw new Error('re-expanding our section should keep the solo panel open')
if (sectionClicks !== beforeReopenClicks + 1) throw new Error('the pill should expand our section through its own header')
console.log(`[${lang}] pill expands our collapsed header instead of closing: ok`)
pill.props.onClick()
await new Promise((resolve) => setTimeout(resolve, 600))

// ---- 2h) both open: clicking Context's title collapses Context; the pill then hides only ours
userClickPanelToggle()
if (!panelOpen) throw new Error('the panel did not open for the both-open collapse test')
pill.props.onClick()
if (!detailOpenActive || detailFocusActive) throw new Error('the both-open state was not reached')
// Not in focus mode: our capture listener must let Context's own toggle run.
contextExpanded = true
dispatchClick(contextCollapseButton)
if (contextExpanded) throw new Error('Context did not collapse from its own title in the both-open state')
pill.props.onClick()
if (detailOpenActive) throw new Error('the pill did not hide only the balance section after Context collapsed')
if (!panelOpen) throw new Error('hiding the balance section closed a Context panel')
userClickPanelToggle()
await new Promise((resolve) => setTimeout(resolve, 400))
console.log(`[${lang}] Context can collapse normally when both are open: ok`)

// ---- 2i) with the balance switch on, the panel toggle flips Context: solo ↔ both
pill.props.onClick()
await new Promise((resolve) => setTimeout(resolve, 150))
if (!panelOpen || !detailFocusActive) throw new Error('solo view did not open for the panel-toggle test')
userClickPanelToggle()
if (!panelOpen) throw new Error('the panel toggle in the solo view closed the panel instead of showing the rest of the Session panel')
if (detailFocusActive) throw new Error('the panel toggle in the solo view did not lift focus mode')
if (!detailOpenActive) throw new Error('the panel toggle in the solo view dropped the balance section')
console.log(`[${lang}] panel toggle in solo opens the full Session panel (Context joins): ok`)
// With Context folded away by the reader, the toggle from "both" hides only Context.
contextExpanded = false
userClickPanelToggle()
if (!panelOpen) throw new Error('the toggle in the both view closed the whole panel instead of hiding Context')
if (!detailFocusActive) throw new Error('the toggle in the both view did not return to the balance-only view')
if (!detailOpenActive) throw new Error('the toggle in the both view dropped the balance section')
console.log(`[${lang}] panel toggle in both hides Context and keeps the balance panel: ok`)
userClickPanelToggle()
if (!panelOpen || detailFocusActive) throw new Error('the toggle did not bring Context back beside the balance section')
if (!contextExpanded) throw new Error('a previously folded Context did not come back expanded')
console.log(`[${lang}] panel toggle again brings Context back expanded: ok`)
userClickPanelToggle()
if (!panelOpen || !detailFocusActive) throw new Error('the second toggle did not go back to the balance-only view')
pill.props.onClick()
await new Promise((resolve) => setTimeout(resolve, 600))
if (panelOpen || detailOpenActive || detailFocusActive) throw new Error('the pill could not close the balance-only panel')
// With the balance off, the toggle still opens/closes Context alone; the pill makes both.
userClickPanelToggle()
if (!panelOpen || detailOpenActive) throw new Error('the panel toggle should open Context only')
userClickPanelToggle()
if (panelOpen) throw new Error('the panel toggle did not close the Context-only panel')
userClickPanelToggle()
if (!panelOpen || detailOpenActive) throw new Error('the panel toggle did not reopen Context only')
pill.props.onClick()
if (!detailOpenActive || detailFocusActive) throw new Error('the pill did not add the balance section beside Context')
userClickPanelToggle()
if (!panelOpen || !detailFocusActive) throw new Error('in both, the toggle should hide Context and keep the balance panel')
pill.props.onClick()
await new Promise((resolve) => setTimeout(resolve, 600))
if (panelOpen || detailOpenActive || detailFocusActive) throw new Error('closing the balance-only view with the pill failed')
console.log(`[${lang}] with the balance off the toggle still opens/closes Context only: ok`)

// ---- 2j) solo → left-side Context Insights (a global page) keeps the panel afloat
pill.props.onClick()
await new Promise((resolve) => setTimeout(resolve, 150))
if (!panelOpen || !detailOpenActive || !detailFocusActive) throw new Error('solo view did not open for the global-page test')
if (detailDockActive) throw new Error('the floating copy showed on the Chat view, where the Session panel has a seat')
// The Session section has rendered this Session's projection before navigating.
render(DetailPanel, { t, sessionId: 's1', useProjection: sessionTokens })
view = 'global'
dispatchClick({ closest: () => null })
await new Promise((resolve) => setTimeout(resolve, 450))
if (!detailOpenActive) throw new Error('switching to a global page dropped the balance switch')
if (!detailDockActive) throw new Error('switching to a global page did not show the floating copy')
const floating = render(FloatPanel, { t })
if (floating === null || floating.props?.['data-dsh-api-monitor-float'] === undefined) {
  throw new Error('the floating panel did not render on the global page')
}
const floatText = collectText(floating).join(' | ')
console.log(`[${lang}] floating panel text:`, floatText.slice(0, 140))
const titleText = lang === 'zh' ? 'API 余额与用量' : 'API balance and usage'
const sessionLine = lang === 'zh' ? '本会话' : 'This session'
if (!floatText.includes(titleText)) throw new Error('the floating panel is missing its title')
const contentMarkers = lang === 'zh' ? ['余额', '额度使用'] : ['Balance', 'Quota used']
if (!contentMarkers.some((text) => floatText.includes(text))) throw new Error('the floating panel rendered no balance content')
if (!floatText.includes(sessionLine)) throw new Error('the floating copy lost the cached Session token line')
// Back on Chat: the Session section takes over again with the same solo switch.
view = 'chat'
dispatchClick({ closest: () => null })
await new Promise((resolve) => setTimeout(resolve, 450))
if (detailDockActive) throw new Error('the floating copy stayed on top of the Session panel')
if (!detailOpenActive || !detailFocusActive || !panelOpen) throw new Error('returning to Chat lost the solo balance view')
if (render(FloatPanel, { t }) !== null) throw new Error('the floating copy still renders on the Chat view')
// Global page again: the floating copy can be closed from its own title bar.
view = 'global'
dispatchClick({ closest: () => null })
await new Promise((resolve) => setTimeout(resolve, 450))
const floatingAgain = render(FloatPanel, { t })
const closeLabel = lang === 'zh' ? '收起' : 'Collapse'
const closeButton = buttonsOf(floatingAgain).find((node) => collectText(node).join('') === closeLabel)
if (closeButton === undefined) throw new Error('the floating panel has no close control')
closeButton.props.onClick()
if (detailOpenActive || detailFocusActive || detailDockActive) {
  throw new Error('closing the floating copy left a switch on')
}
if (render(FloatPanel, { t }) !== null) throw new Error('the floating copy did not disappear after being closed')
view = 'chat'
dispatchClick({ closest: () => null })
await new Promise((resolve) => setTimeout(resolve, 450))
if (detailOpenActive) throw new Error('the closed floating copy came back when Chat returned')
if (panelOpen) userClickPanelToggle()
await new Promise((resolve) => setTimeout(resolve, 450))
console.log(`[${lang}] solo balance survives a global page and returns to the Session panel: ok`)

// ---- 2k) a no-seat Conversation view (trajectory): the pill floats the panel
view = 'trajectory'
pill.props.onClick()
if (!detailOpenActive || !detailDockActive) throw new Error('the pill did not float the balance panel on the trajectory view')
if (detailFocusActive !== true) throw new Error('the pill-opened floating panel should remember the solo intent')
if (render(FloatPanel, { t }) === null) throw new Error('the floating panel did not render on the trajectory view')
pill.props.onClick()
if (detailOpenActive || detailDockActive || detailFocusActive) throw new Error('the second pill press did not hide the floating panel')
if (render(FloatPanel, { t }) !== null) throw new Error('the hidden floating panel still renders')
pill.props.onClick()
if (!detailOpenActive || !detailDockActive) throw new Error('the pill did not show the floating panel again')
view = 'chat'
dispatchClick({ closest: () => null })
await new Promise((resolve) => setTimeout(resolve, 450))
if (!panelOpen || !detailOpenActive || !detailFocusActive) throw new Error('returning to Chat did not open the solo balance panel for the pill-opened float')
if (detailDockActive) throw new Error('the floating copy stayed beside the Session panel')
pill.props.onClick()
await new Promise((resolve) => setTimeout(resolve, 600))
if (panelOpen || detailOpenActive || detailFocusActive) throw new Error('the pill could not close the panel after the trajectory round trip')
console.log(`[${lang}] pill floats the panel on a no-seat view and returns to a solo Session panel: ok`)

// ---- 3) the section body renders the detail panel
const open = render(DetailPanel, { t, sessionId: 's1', useProjection: sessionTokens })
const panelText = collectText(open).join(' | ')
console.log(`\n[${lang}] panel text:\n${panelText}`)
if (!panelText.toLowerCase().includes('token')) throw new Error('the panel is missing its token section')
if (panelText.length < 120) throw new Error('the panel rendered suspiciously little text')
const panelButtons = buttonsOf(open).map((node) => collectText(node).join(''))
console.log(`\n[${lang}] panel buttons:`, panelButtons.join(', '))
if (panelButtons.length < 1) throw new Error('the panel is missing its refresh control')

// ---- 3b) hourly chart: a gray peak track behind each slot, value bars, hover labels
const chartSvgs = find(open, (node) => node.type === 'svg')
if (chartSvgs.length === 0) throw new Error('the panel rendered no hourly chart')
const chartSlots = (chartSvgs[0].props.children ?? []).filter((node) => node !== null && node !== undefined)
if (chartSlots.length !== 24) throw new Error(`expected 24 hourly slots, got ${chartSlots.length}`)
const hoverLabels = []
const barNodes = []
for (const slot of chartSlots) {
  const parts = (slot.props.children ?? []).filter((node) => node !== null && node !== undefined)
  const track = parts[0]
  if (track.type !== 'rect' || track.props.fill !== 'var(--dsw-alias-border-l2)' || track.props.height !== 44) {
    throw new Error('an hourly slot has no gray full-height peak track')
  }
  const label = slot.props['aria-label']
  if (typeof label !== 'string' || !/^\d\d-\d\d \d\d:00 · /.test(label)) {
    throw new Error(`unexpected hourly hover label: ${label}`)
  }
  hoverLabels.push(label)
  if (parts.length === 2) {
    const bar = parts[1]
    if (bar.props.fill !== 'var(--dsw-alias-brand-primary)') throw new Error('the value bar is not the accent colour')
    if (bar.props.y < 0 || bar.props.y + bar.props.height > 44.01) throw new Error('a value bar escapes its peak track')
    barNodes.push(bar)
  }
}
if (hoverLabels.every((label) => !/Used|已用|Spend|消耗|¥/.test(label))) {
  throw new Error('the hourly hover labels carry no usage figure')
}
if (!/峰值|peak/i.test(panelText)) throw new Error('the hourly chart caption does not name the peak')
const spendShown = payload.spend !== null && payload.spend !== undefined
for (const bar of barNodes) {
  const animation = bar.props.style?.animation ?? ''
  if (spendShown) {
    if (bar.props['data-bar-in'] === undefined || !/dsh-api-monitor-bar-in/.test(animation)) {
      throw new Error('the spend chart value bars have no fade-in animation')
    }
  } else if (bar.props['data-bar-in'] !== undefined || animation !== '') {
    throw new Error('only the spend chart bars should animate in')
  }
}
if (spendShown && barNodes.length > 0) {
  console.log(`[${lang}] spend bars fade in, e.g. ${barNodes[barNodes.length - 1].props.style.animation}`)
}
if (!/@keyframes dsh-api-monitor-bar-in/.test(styleSheetText)) {
  throw new Error('the spend bar fade-in keyframes were not injected')
}
if (!/@keyframes dsh-api-monitor-outline-in/.test(styleSheetText) || !/\[data-hover-outline\][^{]*\{[^}]*animation:/.test(styleSheetText)) {
  throw new Error('the hovered bar outline has no fade-in animation')
}
console.log(`[${lang}] hourly chart: 24 gray peak tracks + hover labels, e.g. ${hoverLabels[hoverLabels.length - 1]}`)

// ---- 3c) quota-window rows wrap at the narrow panel width instead of scrolling sideways
if (payload.balance?.shape === 'windows') {
  const windowRows = find(
    open,
    (node) =>
      node.type === 'div' &&
      node.props?.style?.display === 'flex' &&
      node.props?.style?.flexWrap === 'wrap' &&
      /(滚动|Rolling) 5h/.test(collectText(node).join('')),
  )
  if (windowRows.length === 0) {
    throw new Error('the quota-window row should wrap instead of forcing a horizontal scrollbar')
  }
  for (const child of windowRows[0].props.children) {
    if (child !== null && child !== undefined && child.props?.style?.whiteSpace === 'nowrap' && child.props.style.width !== undefined) {
      throw new Error('the quota-window row still pins a fixed width that can overflow the 300px panel')
    }
  }
  console.log(`[${lang}] quota-window row wraps instead of forcing a horizontal scrollbar: ok`)
}

// ---- 4) the failure path
routePayload = {
  ok: false,
  fetchedAt: Date.now(),
  refreshSeconds: 60,
  provider: { id: 'deepseek', label: 'DeepSeek API', shape: 'money', source: 'model' },
  available: [],
  balance: null,
  error: { message: 'missing credential: DEEPSEEK_API_KEY' },
  spend: null,
  windowsTrend: null,
  tokens: null,
  history: null,
}
buttonsOf(open)[0].props.onClick()
await new Promise((resolve) => setTimeout(resolve, 60))
const erroredPanel = render(DetailPanel, { t, sessionId: 's1', useProjection: sessionTokens })
const errorText = collectText(erroredPanel).join(' | ')
console.log(`\n[${lang}] failure state text:\n${errorText}`)
if (!errorText.includes('DEEPSEEK_API_KEY')) throw new Error('the failure reason is not shown')
const erroredPill = render(HeaderPill, { t, sessionId: 's1' })
console.log(`[${lang}] failure state pill:`, JSON.stringify(erroredPill.props.title))

// ---- 5) an empty first run (no data yet, no error)
routePayload = {
  ok: true,
  fetchedAt: Date.now(),
  refreshSeconds: 60,
  provider: null,
  available: [],
  balance: null,
  error: null,
  spend: null,
  windowsTrend: null,
  tokens: null,
  history: null,
}
buttonsOf(erroredPanel)[0].props.onClick()
await new Promise((resolve) => setTimeout(resolve, 60))
const emptyPill = render(HeaderPill, { t, sessionId: 's1' })
const emptyText = collectText(emptyPill).join('')
console.log(`[${lang}] empty state pill:`, JSON.stringify(emptyText), JSON.stringify(emptyPill.props.title))
if (emptyText.trim().length === 0) throw new Error('the empty-state pill renders nothing at all')

console.log(`\n[${lang}] client render harness passed`)
// The plugin owns a 60s poll interval; end the process explicitly.
process.exit(0)
