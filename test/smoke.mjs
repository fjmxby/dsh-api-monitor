import assert from 'node:assert/strict'
import { routeFor, fetchRoute, parseAccountSnapshot } from '../host/providers.js'
import {
  appendSample,
  sampleOf,
  spendBetween,
  spendBuckets,
  windowsTrend,
} from '../host/ledger.js'

const realFetch = globalThis.fetch

// ---- opencode windows, using the shape captured from the live endpoint
globalThis.fetch = async (url) => {
  if (String(url).includes('zen/go/v1/usage')) {
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          usage: {
            rolling: { status: 'ok', percent: 42.5, resetsAt: '2026-11-30T20:00:00.000Z' },
            weekly: { status: 'ok', percent: 12.25, resetsAt: '2026-12-06T00:00:00.000Z' },
            monthly: { status: 'ok', percent: 8, resetsAt: '2026-12-31T00:00:00.000Z' },
          },
        }
      },
    }
  }
  throw new Error('unexpected url ' + url)
}

const opencode = routeFor('opencodego', {})
assert.equal(opencode.id, 'opencodego')
assert.equal(opencode.shape, 'windows')
const windows = await fetchRoute(opencode, { resolveKey: async () => 'k' })
assert.deepEqual(
  windows.windows.map((w) => [w.key, w.percent]),
  [
    ['rolling', 42.5],
    ['weekly', 12.25],
    ['monthly', 8],
  ],
)
assert.equal(windows.windows[0].resetsAt, '2026-11-30T20:00:00.000Z')

// A credential that is missing must be reported, never guessed.
await assert.rejects(
  () => fetchRoute(opencode, { resolveKey: async () => undefined }),
  /missing credential: OPENCODEGO_API_KEY or OPENCODE_GO_API_KEY/,
)

// ---- deepseek money
globalThis.fetch = async () => ({
  ok: true,
  status: 200,
  async json() {
    return {
      is_available: true,
      balance_infos: [
        { currency: 'CNY', total_balance: '13.79', granted_balance: '5.00', topped_up_balance: '8.79' },
      ],
    }
  },
})
const deepseek = routeFor('deepseek', {})
assert.equal(deepseek.id, 'deepseek')
const money = await fetchRoute(deepseek, { resolveKey: async () => 'sk-x' })
assert.deepEqual(money.wallets[0], { currency: 'CNY', total: '13.79', granted: '5.00', toppedUp: '8.79' })

// ---- account snapshot
const account = parseAccountSnapshot({
  status: 'ready',
  value: [{ currency: 'CNY', balance: '8.79' }],
  bonusWallets: [{ currency: 'CNY', balance: '5.00' }],
})
assert.deepEqual(account.wallets, [{ currency: 'CNY', total: '13.79', granted: '5.00', toppedUp: '8.79' }])
assert.throws(() => parseAccountSnapshot({ status: 'expired' }), /not ready/)
assert.throws(() => parseAccountSnapshot(null), /returned nothing/)

// ---- aliases and unknown vendors
assert.equal(routeFor('opencode-go', {}).id, 'opencodego')
assert.equal(routeFor('OpenCodeGo', {}).id, 'opencodego')
assert.equal(routeFor('deepseek-official', {}).id, 'deepseek-official')
assert.equal(routeFor('some-deepseek-relay', {}).id, 'deepseek')
assert.equal(routeFor('totally-unknown', {}), undefined)

// ---- custom provider
const custom = routeFor('my-relay', {
  'my-relay': {
    label: 'My relay',
    shape: 'money',
    url: 'https://relay.example.com/v1/balance',
    keyRef: 'MY_RELAY_API_KEY',
    parse: { wallets: 'data.wallets', total: 'amount', granted: 'bonus', toppedUp: 'paid' },
  },
})
assert.equal(custom.id, 'my-relay')
assert.equal(custom.label, 'My relay')
globalThis.fetch = async () => ({
  ok: true,
  status: 200,
  async json() {
    return {
      data: {
        wallets: [{ currency: 'USD', amount: '4.5', bonus: '0.5', paid: '4' }],
      },
    }
  },
})
const customResult = await fetchRoute(custom, { resolveKey: async () => 'k' })
assert.deepEqual(customResult.wallets[0], { currency: 'USD', total: '4.50', granted: '0.50', toppedUp: '4.00' })

globalThis.fetch = realFetch

// ---- ledger
const ledger = { samples: [] }
const now = Date.UTC(2026, 10, 30, 12, 0, 0)
const minute = 60 * 1000
const hours = (n) => now - n * 60 * minute

appendSample(ledger, sampleOf({ shape: 'money', wallets: [{ currency: 'CNY', total: '10.00' }] }, hours(3)), hours(3))
appendSample(ledger, sampleOf({ shape: 'money', wallets: [{ currency: 'CNY', total: '8.00' }] }, hours(2)), hours(2))
// A top-up must not be read as negative usage.
appendSample(ledger, sampleOf({ shape: 'money', wallets: [{ currency: 'CNY', total: '30.00' }] }, hours(1)), hours(1))
appendSample(ledger, sampleOf({ shape: 'money', wallets: [{ currency: 'CNY', total: '27.50' }] }, hours(0)), hours(0))

assert.equal(spendBetween(ledger, hours(3), now, 'CNY'), 4.5)
assert.equal(spendBetween(ledger, hours(1), now, 'CNY'), 2.5)
const buckets = spendBuckets(ledger, now, 60 * minute, 4, 'CNY')
assert.deepEqual(buckets, [null, null, 2, 2.5])
assert.equal(buckets.filter((v) => v === null).length, 2, 'buckets without a sample stay empty')

// An identical sample inside the debounce window is not duplicated.
const before = ledger.samples.length
assert.equal(appendSample(ledger, sampleOf({ shape: 'money', wallets: [{ currency: 'CNY', total: '27.50' }] }, now), now), false)
assert.equal(ledger.samples.length, before)

// A changed balance inside the debounce window is still recorded.
assert.equal(appendSample(ledger, sampleOf({ shape: 'money', wallets: [{ currency: 'CNY', total: '1.00' }] }, now), now), true)

// Windows samples land in their own shape.
const windowLedger = { samples: [] }
for (let i = 3; i >= 0; i -= 1) {
  appendSample(windowLedger, sampleOf({ shape: 'windows', windows: [{ key: 'rolling', percent: i * 10 }] }, hours(i)), hours(i))
}
assert.deepEqual(windowsTrend(windowLedger, now, 60 * minute, 4, 'rolling'), [null, 30, 20, 0])

console.log('all provider + ledger checks passed')



