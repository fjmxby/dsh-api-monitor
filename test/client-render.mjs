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

globalThis.document = {
  documentElement: { lang },
  visibilityState: 'visible',
  addEventListener() {},
  removeEventListener() {},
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
const ctx = {
  get() {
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
if (registered.size !== 2) throw new Error(`expected 2 slot registrations, got ${registered.size}`)

await new Promise((resolve) => setTimeout(resolve, 60))
if (routeCalls === 0) throw new Error('the plugin did not poll the Host route')

const HeaderPill = registered.get('conversation.session.header.utilities').component
const DetailPanel = registered.get('conversation.input.dock').component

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
if (pill.props['aria-controls'] === undefined) throw new Error('the pill does not point at the panel')

// ---- 2) the panel, closed
const closed = render(DetailPanel, { t, sessionId: 's1', useProjection: sessionTokens })
if (closed !== null) throw new Error('the panel must render nothing while closed')
console.log(`[${lang}] closed panel renders null: ok`)

// ---- 3) open it through the pill's own handler, then render again
pill.props.onClick()
const open = render(DetailPanel, { t, sessionId: 's1', useProjection: sessionTokens })
if (open === null) throw new Error('the panel stayed closed after the pill click')
const panelText = collectText(open).join(' | ')
console.log(`\n[${lang}] panel text:\n${panelText}`)
if (open.props.id === undefined) throw new Error('the panel has no id for aria-controls')
if (!panelText.toLowerCase().includes('token')) throw new Error('the panel is missing its token section')
if (panelText.length < 120) throw new Error('the panel rendered suspiciously little text')
const panelButtons = buttonsOf(open).map((node) => collectText(node).join(''))
console.log(`\n[${lang}] panel buttons:`, panelButtons.join(', '))
if (panelButtons.length < 2) throw new Error('the panel is missing its refresh or close control')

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
