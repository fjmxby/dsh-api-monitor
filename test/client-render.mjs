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
let detailFocusActive = false
let focusStyles = 0

const panelToggleNode = {
  getAttribute(name) {
    return name === 'aria-expanded' ? String(panelOpen) : null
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
const sectionNode = {
  querySelector(selector) {
    return selector === '[data-section-collapse]' ? sectionCollapseButton : null
  },
  scrollIntoView() {
    scrolled = true
  },
}
globalThis.document = {
  documentElement: {
    lang,
    setAttribute(name) {
      if (name === 'data-dsh-api-monitor-focus') detailFocusActive = true
    },
    removeAttribute(name) {
      if (name === 'data-dsh-api-monitor-focus') detailFocusActive = false
    },
  },
  head: {
    appendChild() {
      focusStyles += 1
    },
  },
  visibilityState: 'visible',
  addEventListener() {},
  removeEventListener() {},
  createElement(tag) {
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
    return id === 'dsh-session-panel-toggle-s1' ? panelToggleNode : null
  },
  querySelector(selector) {
    if (selector === '[data-session-panel-section="dsh-api-monitor"]') return panelOpen ? sectionNode : null
    return null
  },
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
if (registered.size !== 3) throw new Error(`expected 3 slot registrations, got ${registered.size}`)
const sectionRegistration = registered.get('conversation.session.panel.section')
if (sectionRegistration === undefined) throw new Error('the Session-panel section was not registered')
if (sectionRegistration.options.id !== 'dsh-api-monitor') throw new Error('unexpected section id')
if (typeof sectionRegistration.options.label !== 'function' || sectionRegistration.options.label().length === 0) {
  throw new Error('the Session-panel section has no label')
}
if (registered.get('sidebar.right.pane.tab') === undefined) {
  throw new Error('the legacy right-sidebar tab body was not registered')
}
if (sidebarTabs.length !== 1 || sidebarTabs[0].kind !== 'api-balance-monitor') {
  throw new Error('the legacy right-sidebar tab type was not registered')
}

await new Promise((resolve) => setTimeout(resolve, 60))
if (routeCalls === 0) throw new Error('the plugin did not poll the Host route')

const HeaderPill = registered.get('conversation.session.header.utilities').component
const DetailPanel = sectionRegistration.component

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

// ---- 2) clicking the pill opens the Session panel and reveals the section
pill.props.onClick()
await new Promise((resolve) => setTimeout(resolve, 150))
if (toggleClicks !== 1) throw new Error('the pill click did not open the Session panel')
if (!scrolled) throw new Error('the pill click did not reveal the balance section')
if (!detailFocusActive || focusStyles !== 1) throw new Error('the pill did not enter focus-only mode')
if (sectionClicks !== 0) throw new Error('opening the pill changed another section')
console.log(`[${lang}] pill opens only the balance section: ok`)

// ---- 2b) a second pill click retracts the panel; a third reopens it
pill.props.onClick()
if (panelOpen || toggleClicks !== 2) throw new Error('the second pill click did not retract the Session panel')
if (detailFocusActive || focusStyles !== 0) throw new Error('focus mode outlived the retracted panel')
pill.props.onClick()
await new Promise((resolve) => setTimeout(resolve, 150))
if (!panelOpen || toggleClicks !== 3) throw new Error('the third pill click did not reopen the Session panel')
if (!detailFocusActive) throw new Error('the reopened panel did not return to focus-only mode')
console.log(`[${lang}] pill toggles the panel: ok`)

// ---- 3) the section body renders the detail panel
const open = render(DetailPanel, { t, sessionId: 's1', useProjection: sessionTokens })
const panelText = collectText(open).join(' | ')
console.log(`\n[${lang}] panel text:\n${panelText}`)
if (!panelText.toLowerCase().includes('token')) throw new Error('the panel is missing its token section')
if (panelText.length < 120) throw new Error('the panel rendered suspiciously little text')
const panelButtons = buttonsOf(open).map((node) => collectText(node).join(''))
console.log(`\n[${lang}] panel buttons:`, panelButtons.join(', '))
if (panelButtons.length < 1) throw new Error('the panel is missing its refresh control')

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
