/**
 * Vendor routes for balance / usage reads.
 *
 * Each route knows exactly one endpoint and returns one of two normalized
 * shapes, so the panel never branches on a vendor name:
 *   - `money`   — wallet amounts (total / granted / topped up) per currency
 *   - `windows` — quota windows (percent used + reset time), e.g. rolling 5h
 *
 * Failure policy: a route throws on anything it cannot read faithfully. The
 * caller turns that into a visible error. No route ever invents `0`.
 */

/** Poll timeout for one vendor request. */
const TIMEOUT_MS = 20_000
/** Extra attempts after the first one. */
const RETRIES = 2

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function requestOnce(url, init) {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) })
  return response
}

/**
 * Fetch with a timeout and bounded retries.
 * @param {string} url
 * @param {{ headers?: Record<string, string>, method?: string }} init
 */
async function requestWithRetry(url, init) {
  let last
  for (let attempt = 0; attempt <= RETRIES; attempt += 1) {
    try {
      return await requestOnce(url, init)
    } catch (error) {
      last = error
      if (attempt < RETRIES) await sleep(700 * (attempt + 1))
    }
  }
  throw last instanceof Error ? last : new Error(String(last))
}

/** Non-empty string or throw. */
function text(value, what) {
  if (typeof value !== 'string' || value.length === 0) throw new Error(`missing field: ${what}`)
  return value
}

/** Finite number or throw. */
function num(value, what) {
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) throw new Error(`invalid field: ${what}`)
  return parsed
}

/** Two-decimal money string from a vendor value. */
function money(value, what) {
  const raw = text(value, what)
  const parsed = Number(raw)
  if (!Number.isFinite(parsed)) throw new Error(`invalid amount: ${what}`)
  return parsed.toFixed(2)
}

function objectOf(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : undefined
}

/**
 * Read a dotted path (`data.usage`) out of a decoded JSON body.
 * @param {unknown} root
 * @param {string | undefined} path
 */
function pick(root, path) {
  if (typeof path !== 'string' || path.length === 0) return root
  let cursor = root
  for (const segment of path.split('.')) {
    const holder = objectOf(cursor) ?? (Array.isArray(cursor) ? cursor : undefined)
    if (holder === undefined) return undefined
    cursor = holder[segment]
    if (cursor === undefined) return undefined
  }
  return cursor
}

// ---------------------------------------------------------------- vendors

/**
 * OpenCode Zen "Go" plan: three rolling quota windows, percent based.
 * `GET https://opencode.ai/zen/go/v1/usage` (Bearer).
 */
async function fetchOpenCodeWindows({ key }) {
  const base = 'https://opencode.ai/zen/go/v1/usage'
  const response = await requestWithRetry(base, { headers: { Authorization: `Bearer ${key}` } })
  if (response.status === 404) throw new Error('this endpoint is not on your plan (HTTP 404)')
  if (!response.ok) throw new Error(`usage HTTP ${response.status}`)
  const body = await response.json()
  const usage = objectOf(objectOf(body)?.usage)
  if (usage === undefined) throw new Error('response has no "usage" object')
  const windows = []
  for (const [id, label] of [
    ['rolling', '5h'],
    ['weekly', 'week'],
    ['monthly', 'month'],
  ]) {
    const entry = objectOf(usage[id])
    if (entry === undefined) throw new Error(`response is missing the "${id}" window`)
    windows.push({
      key: id,
      label,
      percent: num(entry.percent, `${id}.percent`),
      resetsAt: typeof entry.resetsAt === 'string' ? entry.resetsAt : undefined,
      status: typeof entry.status === 'string' ? entry.status : undefined,
    })
  }
  return { shape: 'windows', windows }
}

/**
 * DeepSeek platform balance for an API key.
 * `GET https://api.deepseek.com/user/balance` (Bearer).
 */
async function fetchDeepSeekMoney({ key }) {
  const response = await requestWithRetry('https://api.deepseek.com/user/balance', {
    headers: { Authorization: `Bearer ${key}` },
  })
  if (!response.ok) throw new Error(`balance HTTP ${response.status}`)
  const body = await response.json()
  const infos = objectOf(body)?.balance_infos
  if (!Array.isArray(infos) || infos.length === 0) throw new Error('response has no "balance_infos"')
  const wallets = infos.map((raw, index) => {
    const wallet = objectOf(raw) ?? {}
    return {
      currency: text(wallet.currency, `balance_infos[${index}].currency`),
      total: money(wallet.total_balance, `balance_infos[${index}].total_balance`),
      granted: money(wallet.granted_balance, `balance_infos[${index}].granted_balance`),
      toppedUp: money(wallet.topped_up_balance, `balance_infos[${index}].topped_up_balance`),
    }
  })
  return {
    shape: 'money',
    isAvailable: objectOf(body)?.is_available !== false,
    wallets,
  }
}

/**
 * OpenAI-compatible legacy billing, as one-api / new-api relays serve it:
 *   GET {base}/dashboard/billing/subscription -> hard_limit_usd (USD, the granted total)
 *   GET {base}/dashboard/billing/usage        -> total_usage (spend, in cents)
 * Remaining has to be derived from the two — neither endpoint reports it alone.
 * A relay that already returns the remainder can pass `usageInCents: false`.
 * Historical note: the usage endpoint ignores start/end dates on those relays,
 * so the figure is lifetime spend, not a period.
 */
async function readOpenAIBilling({ init, definition }) {
  const base = text(definition.url, 'url').replace(/\/+$/, '')
  const subscription = await requestWithRetry(`${base}/dashboard/billing/subscription`, init)
  if (!subscription.ok) throw new Error(`billing HTTP ${subscription.status}`)
  const plan = objectOf(await subscription.json())
  if (plan === undefined) throw new Error('subscription response is not an object')
  const total = num(pick(plan, definition.totalField ?? 'hard_limit_usd'), 'hard_limit_usd')
  const usage = await requestWithRetry(`${base}/dashboard/billing/usage`, init)
  if (!usage.ok) throw new Error(`usage HTTP ${usage.status}`)
  const spent = num(
    pick(objectOf(await usage.json()) ?? {}, definition.usageField ?? 'total_usage'),
    'total_usage',
  )
  const remaining = total - (definition.usageInCents === false ? spent : spent / 100)
  if (!Number.isFinite(remaining)) throw new Error('billing endpoints produced no finite balance')
  const currency = typeof definition.currency === 'string' ? definition.currency : 'USD'
  return {
    shape: 'money',
    isAvailable: true,
    wallets: [{ currency, total: remaining.toFixed(2), granted: '0.00', toppedUp: remaining.toFixed(2) }],
  }
}

/**
 * A vendor declared in the row's config, read through the mapping the user
 * supplied. Absent mapping fields fall back to the names the two built-in
 * routes use, so a near-compatible endpoint needs no mapping at all.
 */
function createCustomRoute(definition) {
  const parse = objectOf(definition.parse) ?? {}
  const label = typeof definition.label === 'string' ? definition.label : definition.id
  return {
    id: definition.id,
    label,
    shape: definition.shape === 'windows' ? 'windows' : 'money',
    keyRefs: typeof definition.keyRef === 'string' ? [definition.keyRef] : [],
    async fetch({ key }) {
      if (typeof definition.url !== 'string' || definition.url.length === 0) {
        throw new Error('custom provider needs a "url"')
      }
      const init = { headers: { ...(objectOf(definition.headers) ?? {}), Authorization: `Bearer ${key}` } }
      if (definition.shape === 'openai-billing') return readOpenAIBilling({ init, definition })
      const response = await requestWithRetry(definition.url, init)
      if (!response.ok) throw new Error(`balance HTTP ${response.status}`)
      const body = await response.json()
      if (definition.shape === 'windows') {
        const list = pick(body, parse.windows ?? 'usage')
        const entries = Array.isArray(list) ? list : [list]
        const windows = entries.map((raw, index) => {
          const entry = objectOf(raw)
          if (entry === undefined) throw new Error(`windows[${index}] is not an object`)
          return {
            key: String(pick(entry, parse.key) ?? index),
            label: String(pick(entry, parse.label) ?? pick(entry, parse.key) ?? index),
            percent: num(pick(entry, parse.percent ?? 'percent'), `windows[${index}].percent`),
            resetsAt: pick(entry, parse.resetsAt ?? 'resetsAt'),
          }
        })
        if (windows.length === 0) throw new Error('response has no windows')
        return { shape: 'windows', windows }
      }
      const list = pick(body, parse.wallets ?? 'balance_infos')
      if (!Array.isArray(list) || list.length === 0) throw new Error('response has no wallet list')
      const wallets = list.map((raw, index) => {
        const wallet = objectOf(raw)
        if (wallet === undefined) throw new Error(`wallets[${index}] is not an object`)
        return {
          currency: text(pick(wallet, parse.currency ?? 'currency'), `wallets[${index}].currency`),
          total: money(pick(wallet, parse.total ?? 'total_balance'), `wallets[${index}].total`),
          granted: money(pick(wallet, parse.granted ?? 'granted_balance'), `wallets[${index}].granted`),
          toppedUp: money(pick(wallet, parse.toppedUp ?? 'topped_up_balance'), `wallets[${index}].toppedUp`),
        }
      })
      return { shape: 'money', isAvailable: true, wallets }
    },
  }
}

/**
 * Built-in routes, keyed by the id a model provider is reported under.
 * @type {Record<string, { label: string, shape: 'money' | 'windows', keyRefs: string[], fetch: (input: { key: string }) => Promise<object> }>}
 */
export const BUILTIN_ROUTES = {
  opencodego: {
    label: 'OpenCode Zen Go',
    shape: 'windows',
    keyRefs: ['OPENCODEGO_API_KEY', 'OPENCODE_GO_API_KEY'],
    fetch: fetchOpenCodeWindows,
  },
  deepseek: {
    label: 'DeepSeek API',
    shape: 'money',
    keyRefs: ['DEEPSEEK_API_KEY'],
    fetch: fetchDeepSeekMoney,
  },
  'deepseek-official': {
    label: 'DeepSeek API',
    shape: 'money',
    keyRefs: ['DEEPSEEK_API_KEY'],
    fetch: fetchDeepSeekMoney,
  },
  'deepseek-account': {
    label: 'DeepSeek account',
    shape: 'money',
    keyRefs: [],
    account: true,
  },
}

/** Model-provider id spellings that share one built-in route. */
const ALIASES = {
  opencode: 'opencodego',
  opencodego: 'opencodego',
  opencodezen: 'opencodego',
  zen: 'opencodego',
  deepseekai: 'deepseek',
  deepseekplatform: 'deepseek',
  deepseek: 'deepseek',
  deepseekofficial: 'deepseek-official',
  deepseekaccount: 'deepseek-account',
  dsh: 'deepseek-account',
  account: 'deepseek-account',
}

/** Loose key so `opencode go` and `opencodego` resolve alike. */
function normalizeId(id) {
  return String(id ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')
}

/** Built-in routes harvested by normalized id. */
const NORMALIZED_ROUTES = new Map(
  Object.entries(BUILTIN_ROUTES).map(([id, route]) => [normalizeId(id), { id, ...route }]),
)

/**
 * Resolve the route for one model provider id.
 * @param {string} modelProvider
 * @param {Record<string, unknown>} customProviders
 */
export function routeFor(modelProvider, customProviders) {
  const raw = String(modelProvider ?? '')
  const loose = normalizeId(raw)
  if (typeof customProviders?.[raw] === 'object' && customProviders[raw] !== null) {
    const definition = { id: raw, ...customProviders[raw] }
    return { ...createCustomRoute(definition), custom: true, modelProvider: raw }
  }
  for (const [candidate, definition] of Object.entries(customProviders ?? {})) {
    if (normalizeId(candidate) === loose && objectOf(definition) !== undefined) {
      return { ...createCustomRoute({ id: candidate, ...definition }), custom: true, modelProvider: raw }
    }
  }
  const alias = ALIASES[loose] ?? loose
  const builtin = NORMALIZED_ROUTES.get(normalizeId(alias))
  if (builtin !== undefined) return { ...builtin, modelProvider: raw }
  // A model provider we have no route for but which names a known vendor.
  if (loose.includes('deepseek')) {
    return { id: 'deepseek', ...BUILTIN_ROUTES.deepseek, modelProvider: raw }
  }
  if (loose.includes('opencode')) {
    return { id: 'opencodego', ...BUILTIN_ROUTES.opencodego, modelProvider: raw }
  }
  return undefined
}

/**
 * Parse the DSH account snapshot shape (`{status, value, bonusWallets}`) into
 * the normalized money shape. Shared by the account route.
 * @param {unknown} snapshot
 */
export function parseAccountSnapshot(snapshot) {
  const root = objectOf(snapshot)
  if (root === undefined) throw new Error('account service returned nothing')
  if (root.status !== 'ready') throw new Error('account balance is not ready (sign in again)')
  const toppedByCurrency = new Map()
  const grantedByCurrency = new Map()
  const add = (map, currency, amount) => {
    const previous = map.get(currency)
    map.set(
      currency,
      previous === undefined
        ? amount
        : ((Math.round(Number(previous) * 100) + Math.round(Number(amount) * 100)) / 100).toFixed(2),
    )
  }
  for (const raw of Array.isArray(root.value) ? root.value : []) {
    const wallet = objectOf(raw)
    if (wallet === undefined) continue
    const currency = typeof wallet.currency === 'string' && wallet.currency ? wallet.currency : 'CNY'
    add(toppedByCurrency, currency, money(wallet.balance, 'account balance'))
  }
  for (const raw of Array.isArray(root.bonusWallets) ? root.bonusWallets : []) {
    const wallet = objectOf(raw)
    if (wallet === undefined) continue
    if (typeof wallet.currency !== 'string' || wallet.currency.length === 0) continue
    add(grantedByCurrency, wallet.currency, money(wallet.balance, 'account bonus'))
  }
  for (const currency of grantedByCurrency.keys()) {
    if (!toppedByCurrency.has(currency)) toppedByCurrency.set(currency, '0.00')
  }
  if (toppedByCurrency.size === 0) throw new Error('this account has no wallet balance yet')
  const wallets = [...toppedByCurrency.entries()].map(([currency, toppedUp]) => {
    const granted = grantedByCurrency.get(currency) ?? '0.00'
    const total = (
      (Math.round(Number(granted) * 100) + Math.round(Number(toppedUp) * 100)) /
      100
    ).toFixed(2)
    return { currency, total, granted, toppedUp }
  })
  return { shape: 'money', isAvailable: true, wallets }
}

/**
 * Fetch one route, resolving its API key through the credential service.
 * @param {object} route
 * @param {object} deps
 * @param {(ref: string) => Promise<string | undefined>} deps.resolveKey
 * @param {() => Promise<unknown>} [deps.readAccount]
 */
export async function fetchRoute(route, deps) {
  if (route.account === true) {
    if (typeof deps.readAccount !== 'function') throw new Error('no signed-in DeepSeek account in this profile')
    return parseAccountSnapshot(await deps.readAccount())
  }
  let key
  for (const ref of route.keyRefs ?? []) {
    const resolved = await deps.resolveKey(ref)
    if (resolved) {
      key = resolved
      break
    }
  }
  if (!key) {
    const refs = route.keyRefs ?? []
    throw new Error(refs.length === 0 ? 'no credential configured' : `missing credential: ${refs.join(' or ')}`)
  }
  return route.fetch({ key })
}

export const CURRENCY_SYMBOLS = { CNY: '\u00a5', USD: '$', HKD: 'HK$', EUR: '\u20ac', JPY: '\u00a5' }
