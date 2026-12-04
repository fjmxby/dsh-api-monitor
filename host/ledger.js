/**
 * Balance-sample ledger: the only way to show spend for providers that expose
 * a balance but no usage endpoint.
 *
 * A sample records what the vendor reported at one instant. Spend is then the
 * total of the *decreases* between consecutive samples — a vendor balance only
 * falls when money is consumed, while a rise is a top-up and must not cancel
 * that consumption out. This is a measured figure, not an estimate: it can lag
 * between two samples and it cannot split a single poll interval.
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { homedir } from 'node:os'

/** Two weeks of history is plenty for a 24h chart and a 7-day total. */
const MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000
/** Floor between two stored samples, so an idle poll does not grow the file. */
const MIN_GAP_MS = 5 * 60 * 1000
/** Hard cap on stored samples. */
const MAX_SAMPLES = 6000

/** Where the ledger lives: `$DSH_HOME/plugin-data/<package>`. */
export function ledgerPath() {
  const home = process.env.DSH_HOME || join(homedir(), '.dsh')
  return join(home, 'plugin-data', 'api-balance-monitor', 'ledger.json')
}

/** @param {string} file */
export async function loadLedger(file) {
  try {
    const parsed = JSON.parse(await readFile(file, 'utf8'))
    if (Array.isArray(parsed?.samples)) {
      return { version: 1, samples: parsed.samples.filter((s) => typeof s?.t === 'number') }
    }
  } catch {
    // First run, or a corrupt file we can simply start over from.
  }
  return { version: 1, samples: [] }
}

/** @param {string} file @param {{ samples: unknown[] }} ledger */
export async function saveLedger(file, ledger) {
  await mkdir(dirname(file), { recursive: true })
  const temporary = `${file}.${process.pid}.tmp`
  await writeFile(temporary, JSON.stringify(ledger), 'utf8')
  await rename(temporary, file)
}

/** Turn one normalized balance result into a ledger sample (or `null`). */
export function sampleOf(balance, when) {
  if (balance?.shape === 'money' && Array.isArray(balance.wallets)) {
    const money = {}
    for (const wallet of balance.wallets) {
      const value = Number(wallet.total)
      if (Number.isFinite(value)) money[wallet.currency] = value
    }
    return Object.keys(money).length === 0 ? null : { t: when, shape: 'money', money }
  }
  if (balance?.shape === 'windows' && Array.isArray(balance.windows)) {
    const windows = {}
    for (const window of balance.windows) {
      if (Number.isFinite(window.percent)) windows[window.key] = window.percent
    }
    return Object.keys(windows).length === 0 ? null : { t: when, shape: 'windows', windows }
  }
  return null
}

function sameAsPrevious(ledger, sample) {
  const last = ledger.samples[ledger.samples.length - 1]
  if (last === undefined || last.shape !== sample.shape) return false
  if (sample.shape === 'money') return JSON.stringify(last.money) === JSON.stringify(sample.money)
  return JSON.stringify(last.windows) === JSON.stringify(sample.windows)
}

/**
 * Append a sample, prune old ones, and report whether the ledger changed.
 * @returns {boolean} true when the caller should persist.
 */
export function appendSample(ledger, sample, now) {
  if (sample === null) return false
  const last = ledger.samples[ledger.samples.length - 1]
  const tooSoon = last !== undefined && now - last.t < MIN_GAP_MS
  if (tooSoon && sameAsPrevious(ledger, sample)) return false
  ledger.samples.push(sample)
  const floor = now - MAX_AGE_MS
  let keepFrom = 0
  while (keepFrom < ledger.samples.length && ledger.samples[keepFrom].t < floor) keepFrom += 1
  if (keepFrom > 0) ledger.samples.splice(0, keepFrom)
  if (ledger.samples.length > MAX_SAMPLES) ledger.samples.splice(0, ledger.samples.length - MAX_SAMPLES)
  return true
}

/** Total consumed between two instants: the sum of balance falls, never a net change. */
export function spendBetween(ledger, fromMs, toMs, currency) {
  let total = 0
  let previous
  for (const sample of ledger.samples) {
    if (sample.shape !== 'money' || typeof sample.money?.[currency] !== 'number') continue
    if (sample.t < fromMs) {
      previous = sample.money[currency]
      continue
    }
    if (sample.t > toMs) break
    if (previous !== undefined && sample.money[currency] < previous) total += previous - sample.money[currency]
    previous = sample.money[currency]
  }
  return Math.round(total * 100) / 100
}

/**
 * Bucketed consumption for a chart: one entry per bucket, oldest first.
 * Buckets with no sample inside carry `null` so the chart can leave a gap.
 */
export function spendBuckets(ledger, now, bucketMs, count, currency) {
  const start = now - bucketMs * count
  const buckets = new Array(count).fill(null)
  let previous
  for (const sample of ledger.samples) {
    if (sample.shape !== 'money' || typeof sample.money?.[currency] !== 'number') continue
    const value = sample.money[currency]
    if (sample.t < start) {
      previous = value
      continue
    }
    const index = Math.min(count - 1, Math.floor((sample.t - start) / bucketMs))
    if (previous !== undefined && value < previous) {
      const spend = previous - value
      buckets[index] = (buckets[index] ?? 0) + spend
    }
    previous = value
  }
  return buckets.map((value) => (value === null ? null : Math.round(value * 100) / 100))
}

/** Last reported percent per bucket for one quota window. */
export function windowsTrend(ledger, now, bucketMs, count, key) {
  const start = now - bucketMs * count
  const buckets = new Array(count).fill(null)
  for (const sample of ledger.samples) {
    if (sample.shape !== 'windows' || typeof sample.windows?.[key] !== 'number') continue
    if (sample.t < start) continue
    const index = Math.min(count - 1, Math.floor((sample.t - start) / bucketMs))
    buckets[index] = sample.windows[key]
  }
  return buckets
}
