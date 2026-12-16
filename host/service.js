/**
 * Polling, caching, and payload assembly for the balance monitor.
 *
 * The Host owns every network read and every number the browser shows; the
 * Client half only renders this payload. Polls are cached per tracked Session,
 * so a dozen open tabs cost one vendor request.
 */
import { routeFor, fetchRoute, BUILTIN_ROUTES } from './providers.js'
import {
  appendSample,
  ledgerPath,
  loadLedger,
  sampleOf,
  saveLedger,
  spendBetween,
  spendBuckets,
  windowsTrend,
} from './ledger.js'
import { collectTodayTokens } from './tokens.js'

const MIN_REFRESH_SECONDS = 15
const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
const TOKEN_TTL_MS = 60 * 1000

function startOfTodayLocal(now) {
  const date = new Date(now)
  date.setHours(0, 0, 0, 0)
  return date.getTime()
}

/** Metadata the account service expects from a caller; never touches the value. */
function accountClientMetadata(version) {
  return {
    version,
    locale: 'zh-CN',
    timezoneOffsetSeconds: -new Date().getTimezoneOffset() * 60,
  }
}

/**
 * @param {import('cordis').Context} ctx
 * @param {{ refreshSeconds?: number, provider?: string, providers?: Record<string, unknown> }} config
 * @param {string} version
 */
export function createMonitor(ctx, config, version) {
  const refreshSeconds = Math.max(
    MIN_REFRESH_SECONDS,
    Number.isFinite(Number(config.refreshSeconds)) ? Number(config.refreshSeconds) : 60,
  )
  const refreshMs = refreshSeconds * 1000
  const customProviders = config.providers !== null && typeof config.providers === 'object' ? config.providers : {}

  const file = ledgerPath()
  let ledger = { version: 1, samples: [] }
  let ledgerReady = false
  let lastPayload
  let lastPayloadAt = 0
  /** Cache key of the payload in `lastPayload`; a different Session re-polls. */
  let lastKey
  let inFlight
  let inFlightKey
  /** The Session the pill follows; the timer and a bare route call reuse it. */
  let activeSession
  let tokenCache = { at: 0, value: undefined }
  let stopped = false
  /** A provider the user picked in the panel; cleared by choosing `auto` again. */
  let selected

  const credentials = () => ctx.get('credentials')
  const accountService = () => ctx.get('deepseekAccount')

  async function resolveKey(ref) {
    try {
      const resolved = await credentials()?.resolve?.(ref)
      return typeof resolved?.value === 'string' && resolved.value.length > 0 ? resolved.value : undefined
    } catch {
      return undefined
    }
  }

  async function readAccount() {
    const account = accountService()
    if (account === undefined) return undefined
    return account.getBalance(accountClientMetadata(version))
  }

  /** The provider answering in one live Session, when that can still be read. */
  function sessionModelProvider(sessionId) {
    if (typeof sessionId !== 'string' || sessionId.length === 0) return undefined
    try {
      const session = ctx.get('agents')?.get?.(sessionId)?.session
      const context = session?.requestContext?.()
      if (typeof context?.provider === 'string' && context.provider.length > 0) return context.provider
      const provider = session?.requestHeader?.()?.config?.provider
      return typeof provider === 'string' && provider.length > 0 ? provider : undefined
    } catch {
      return undefined
    }
  }

  /** The deployment-wide default provider, for a Session we cannot read. */
  function defaultModelProvider() {
    try {
      return ctx.get('agentDefaultModel')?.currentSelection?.()?.provider
    } catch {
      return undefined
    }
  }

  /** Every route this machine can actually read, for the panel's switcher. */
  async function availableRoutes() {
    const seen = new Set()
    const found = []
    const consider = async (id, route) => {
      const shape = route.shape
      const key = `${id}:${shape}:${(route.keyRefs ?? []).join(',')}`
      if (seen.has(key)) return
      if (route.account === true) {
        if (accountService() === undefined) return
      } else {
        let resolvable = false
        for (const ref of route.keyRefs ?? []) {
          if ((await resolveKey(ref)) !== undefined) {
            resolvable = true
            break
          }
        }
        if (!resolvable) return
      }
      seen.add(key)
      found.push({ id, label: route.label ?? id, shape })
    }
    for (const id of ['opencodego', 'deepseek-official', 'deepseek-account']) {
      const route = BUILTIN_ROUTES[id]
      if (route !== undefined) await consider(id, route)
    }
    for (const [id, definition] of Object.entries(customProviders)) {
      const route = routeFor(id, customProviders)
      if (route !== undefined) await consider(id, route)
    }
    return found
  }

  /** Which vendor this poll should read, and why. */
  async function chooseRoute(sessionId) {
    if (selected !== undefined) {
      const picked = routeFor(selected, customProviders)
      if (picked !== undefined) return { ...picked, source: 'pinned' }
    }
    if (typeof config.provider === 'string' && config.provider !== 'auto') {
      const explicit = routeFor(config.provider, customProviders)
      if (explicit !== undefined) return { ...explicit, source: 'config' }
    }
    // The model answering in front of the user outranks the deployment default:
    // the pill has to describe the account this conversation is billed to.
    const sessionProvider = sessionModelProvider(sessionId)
    const fallbackProvider = defaultModelProvider()
    const modelProvider = sessionProvider ?? fallbackProvider
    for (const [candidate, source] of [
      [sessionProvider, 'session'],
      [fallbackProvider, 'model'],
    ]) {
      const matched = routeFor(candidate, customProviders)
      if (matched !== undefined) return { ...matched, source }
    }
    // Unknown vendor: fall back to an account we can actually read, and say so.
    for (const fallback of ['deepseek-official', 'deepseek-account']) {
      const route = { id: fallback, ...BUILTIN_ROUTES[fallback], modelProvider }
      if (route.account === true) {
        if (accountService() !== undefined) return { ...route, source: 'fallback' }
        continue
      }
      for (const ref of route.keyRefs) {
        if ((await resolveKey(ref)) !== undefined) return { ...route, source: 'fallback' }
      }
    }
    return undefined
  }

  function buildUsage(balance, now) {
    if (balance.shape !== 'money') return { spend: null, windowsTrend: null }
    const currency = balance.wallets[0]?.currency ?? 'CNY'
    return {
      spend: {
        currency,
        today: spendBetween(ledger, startOfTodayLocal(now), now, currency),
        last7d: spendBetween(ledger, now - 7 * DAY, now, currency),
        lastHour: spendBetween(ledger, now - HOUR, now, currency),
        hourly: spendBuckets(ledger, now, HOUR, 24, currency),
        daily: spendBuckets(ledger, now, DAY, 7, currency),
      },
      windowsTrend: null,
    }
  }

  function buildWindowsTrend(balance, now) {
    if (balance.shape !== 'windows') return null
    const primary = balance.windows[0]
    if (primary === undefined) return null
    return { key: primary.key, label: primary.label, hourly: windowsTrend(ledger, now, HOUR, 24, primary.key) }
  }

  async function todayTokens(now) {
    if (tokenCache.value !== undefined && now - tokenCache.at < TOKEN_TTL_MS) return tokenCache.value
    const value = await collectTodayTokens(
      { agents: ctx.get('agents'), sessionQuery: ctx.get('sessionQuery') },
      startOfTodayLocal(now),
    )
    tokenCache = { at: now, value }
    return value
  }

  async function poll(sessionId) {
    const now = Date.now()
    const route = await chooseRoute(sessionId)
    let balance
    let error
    try {
      if (route === undefined) throw new Error('no known balance endpoint for this model provider')
      balance = await fetchRoute(route, { resolveKey, readAccount })
    } catch (failure) {
      error = failure instanceof Error ? failure.message : String(failure)
    }
    if (balance !== undefined) {
      if (!ledgerReady) {
        ledger = await loadLedger(file)
        ledgerReady = true
      }
      if (appendSample(ledger, sampleOf(balance, now), now)) {
        try {
          await saveLedger(file, ledger)
        } catch {
          // Losing the ledger costs history, not the current reading.
        }
      }
    }
    const tokens = await todayTokens(now).catch(() => undefined)
    const available = await availableRoutes().catch(() => [])
    let provider = null
    if (route !== undefined) {
      provider = {
        id: route.id,
        label: route.label,
        shape: route.shape,
        source: route.source,
        modelProvider: route.modelProvider ?? null,
        custom: route.custom === true,
      }
    }
    // A ledger may hold samples of both shapes (quota windows from one
    // provider, money from another). Report the span of the shape on screen,
    // so the spend section never says "sampled 336h" while its chart is empty.
    const shapeSamples = balance === undefined
      ? ledger.samples
      : ledger.samples.filter((sample) => sample.shape === balance.shape)
    const first = shapeSamples[0]
    const last = shapeSamples[shapeSamples.length - 1]
    return {
      ok: error === undefined,
      fetchedAt: now,
      refreshSeconds,
      sessionId: sessionId ?? null,
      provider,
      available,
      balance: balance ?? null,
      error: error === undefined ? null : { message: error },
      spend: balance === undefined ? null : buildUsage(balance, now).spend,
      windowsTrend: balance === undefined ? null : buildWindowsTrend(balance, now),
      tokens: tokens ?? null,
      history: {
        samples: shapeSamples.length,
        spanHours:
          first !== undefined && last !== undefined && last.t > first.t
            ? Math.round(((last.t - first.t) / HOUR) * 10) / 10
            : 0,
      },
    }
  }

  /**
   * Choose which account the monitor reads.
   * @param {string | undefined} providerId a route id, or undefined/`auto` to follow the model
   * @param {string | undefined} sessionId the Session the panel is open in
   */
  function select(providerId, sessionId) {
    const next = providerId === undefined || providerId === '' || providerId === 'auto' ? undefined : providerId
    const changed = next !== selected
    selected = next
    if (changed) {
      tokenCache = { at: 0, value: undefined }
      return refresh(true, sessionId)
    }
    return refresh(false, sessionId)
  }

  /**
   * One poll per tracked Session, shared by every caller: a second request
   * while that Session's poll is in flight waits for it instead of asking the
   * vendor again, and a request for a different Session polls once.
   */
  function refresh(force, sessionId) {
    const target = typeof sessionId === 'string' && sessionId.length > 0 ? sessionId : activeSession
    const key = `${selected ?? ''}\u0000${target ?? ''}`
    const now = Date.now()
    if (!force && lastPayload !== undefined && lastKey === key && now - lastPayloadAt < refreshMs) return lastPayload
    if (inFlight !== undefined) {
      if (inFlightKey === key) return inFlight
      return inFlight.catch(() => undefined).then(() => refresh(true, target))
    }
    if (target !== undefined) activeSession = target
    inFlightKey = key
    inFlight = poll(target)
      .then((payload) => {
        lastPayload = payload
        lastPayloadAt = Date.now()
        lastKey = key
        return payload
      })
      .catch((failure) => {
        const payload = {
          ok: false,
          fetchedAt: Date.now(),
          refreshSeconds,
          sessionId: target ?? null,
          provider: null,
          balance: null,
          error: { message: failure instanceof Error ? failure.message : String(failure) },
          spend: null,
          windowsTrend: null,
          tokens: null,
        }
        lastPayload = payload
        lastPayloadAt = Date.now()
        lastKey = key
        return payload
      })
      .finally(() => {
        inFlight = undefined
        inFlightKey = undefined
      })
    return inFlight
  }

  /** Warm the ledger and take one reading at activation, without blocking. */
  function start() {
    void (async () => {
      try {
        ledger = await loadLedger(file)
      } catch {
        ledger = { version: 1, samples: [] }
      }
      ledgerReady = true
      if (!stopped) await refresh(true, activeSession)
    })()
    const timer = setInterval(() => {
      if (!stopped) void refresh(true, activeSession)
    }, refreshMs)
    timer.unref?.()
    return () => {
      stopped = true
      clearInterval(timer)
    }
  }

  return {
    start,
    refresh,
    select,
    getSnapshot: () => (lastPayload === undefined ? refresh(true, activeSession) : refresh(false, activeSession)),
    info: () => ({ refreshSeconds, ledgerPath: file, samples: ledger.samples.length, selected, activeSession }),
  }
}
