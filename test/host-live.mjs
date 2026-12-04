/**
 * Verification harness: runs the real Host pipeline (provider selection,
 * credential resolution, live vendor request, ledger write, payload assembly)
 * without the web server, so the route's output can be inspected from a
 * terminal. Prints no credential value.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { createMonitor } from '../host/service.js'

function readRefs() {
  const file = join(process.env.DSH_HOME || join(homedir(), '.dsh'), '.credentials.yaml')
  const refs = {}
  let inRefs = false
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (/^refs:\s*$/.test(line)) {
      inRefs = true
      continue
    }
    if (inRefs && /^\S/.test(line)) inRefs = false
    if (!inRefs) continue
    const match = /^\s{2}([A-Za-z0-9_]+):\s*(.+?)\s*$/.exec(line)
    if (match) refs[match[1]] = match[2].replace(/^["']|["']$/g, '')
  }
  return refs
}

const refs = readRefs()
const provider = process.argv[2] ?? 'auto'
const dumpTo = process.argv[3]

function fakeContext(modelProvider) {
  return {
    get(service) {
      if (service === 'credentials') {
        return {
          resolve: async (ref) => (refs[ref] === undefined ? undefined : { value: refs[ref], source: 'store' }),
        }
      }
      if (service === 'agentDefaultModel') return { currentSelection: () => ({ provider: modelProvider, model: 'x' }) }
      return undefined
    },
  }
}

for (const modelProvider of [provider === 'auto' ? 'opencodego' : provider, 'some-unknown-vendor']) {
  const monitor = createMonitor(fakeContext(modelProvider), { refreshSeconds: 60, provider, providers: {} }, '1.0.0')
  const payload = await monitor.refresh(true)
  // Only the first iteration reflects the provider under test; the second is
  // the unknown-vendor fallback probe.
  if (dumpTo !== undefined && modelProvider !== 'some-unknown-vendor') {
    writeFileSync(dumpTo, JSON.stringify(payload), 'utf8')
  }
  console.log(`\n=== model provider: ${modelProvider} (config provider: ${provider}) ===`)
  console.log(
    JSON.stringify(
      {
        ok: payload.ok,
        provider: payload.provider,
        balance: payload.balance,
        spend: payload.spend,
        windowsTrend: payload.windowsTrend,
        tokens: payload.tokens,
        error: payload.error,
      },
      null,
      2,
    ),
  )
}

