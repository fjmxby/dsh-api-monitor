/**
 * Today's token totals for this machine.
 *
 * Two sources, both best effort:
 *   1. live Sessions — folded straight out of the in-memory log, exact;
 *   2. persisted Sessions created today — read through `sessionQuery`, which
 *      is a real log replay, so it runs under a time budget and reports
 *      `partial` rather than blocking the panel.
 *
 * The bucket names match the Host `tokenUsage` projection, so the per-Session
 * figure the browser shows and the machine-wide figure here mean the same
 * thing: `input` is uncached input, cache reads and writes are separate.
 */

/** Bucket an `assistant/message` usage into the projection's four buckets. */
function addUsage(target, usage) {
  if (usage === null || typeof usage !== 'object') return
  const number = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : 0)
  target.input += number(usage.inputTokens)
  target.output += number(usage.outputTokens)
  target.cacheRead += number(usage.cacheReadTokens)
  target.cacheWrite += number(usage.cacheWriteTokens)
}

/** Live Sessions are already in memory; folding their log is cheap. */
function foldLiveSessions(agents, startOfToday, target) {
  let counted = 0
  for (const agent of agents) {
    const session = agent?.session
    if (session === undefined || typeof session.snapshotEvents !== 'function') continue
    let events
    try {
      events = session.snapshotEvents()
    } catch {
      continue
    }
    let used = false
    for (const event of events) {
      if (event?.type !== 'assistant/message') continue
      if (typeof event.time !== 'number' || event.time < startOfToday) continue
      addUsage(target, event.data?.usage)
      used = true
    }
    if (used) counted += 1
  }
  return counted
}

/**
 * Persisted Sessions created today, read one projection snapshot each.
 * The whole pass shares one budget; whatever it did not reach is reported.
 */
async function foldPersistedSessions(query, startOfToday, liveIds, target, budgetMs) {
  if (query === undefined) return { counted: 0, partial: true }
  const deadline = Date.now() + budgetMs
  let records
  try {
    records = await query.listSessions()
  } catch {
    return { counted: 0, partial: true }
  }
  const candidates = records
    .filter((record) => {
      const header = record?.header
      if (header === undefined || liveIds.has(header.id)) return false
      return typeof header.createdAt === 'number' && header.createdAt >= startOfToday
    })
    .slice(0, 30)
  let counted = 0
  let partial = false
  for (const record of candidates) {
    if (Date.now() > deadline) {
      partial = true
      break
    }
    let observation
    try {
      observation = await query.observeSession(record.header.id, { projectionMode: 'all' })
      const tokens = observation?.projections?.values?.tokenUsage
      if (tokens !== undefined && tokens !== null) {
        target.input += typeof tokens.uncachedInputTokens === 'number' ? tokens.uncachedInputTokens : 0
        target.output += typeof tokens.outputTokens === 'number' ? tokens.outputTokens : 0
        target.cacheRead += typeof tokens.cacheReadTokens === 'number' ? tokens.cacheReadTokens : 0
        target.cacheWrite += typeof tokens.cacheWriteTokens === 'number' ? tokens.cacheWriteTokens : 0
        counted += 1
      }
    } catch {
      partial = true
    } finally {
      try {
        await observation?.dispose?.()
      } catch {
        // A lease we never held needs no disposal; a failing one must not
        // abort the remaining sessions.
      }
    }
  }
  return { counted, partial }
}

/**
 * Collect today's token usage.
 * @param {{ agents?: { list(): Iterable<object> }, sessionQuery?: object }} services
 * @param {number} startOfToday epoch ms
 * @returns {Promise<{ input: number, output: number, cacheRead: number, cacheWrite: number, total: number, sessions: number, partial: boolean }>}
 */
export async function collectTodayTokens(services, startOfToday) {
  const buckets = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }
  const liveIds = new Set()
  let live = 0
  try {
    const agents = services.agents?.list?.()
    if (agents !== undefined) {
      for (const agent of agents) {
        const id = agent?.session?.id
        if (id !== undefined) liveIds.add(id)
      }
      live = foldLiveSessions(agents, startOfToday, buckets)
    }
  } catch {
    // A profile without the agent service simply has no live Sessions.
  }
  const persisted = await foldPersistedSessions(services.sessionQuery, startOfToday, liveIds, buckets, 2500)
  return {
    ...buckets,
    total: buckets.input + buckets.output + buckets.cacheRead + buckets.cacheWrite,
    sessions: live + persisted.counted,
    partial: persisted.partial,
  }
}
