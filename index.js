/**
 * Host half of the API balance monitor.
 *
 * Registers one same-origin route the browser half polls. The route is the
 * only entry point: the Client module never talks to a vendor directly, so an
 * API key never reaches the page and no CORS or proxy surface exists.
 */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createMonitor } from './host/service.js'

/** Same-origin path the Client half reads. */
const SNAPSHOT_PATH = '/plugins/api-balance-monitor/snapshot'

const here = dirname(fileURLToPath(import.meta.url))

function packageVersion() {
  try {
    const manifest = JSON.parse(readFileSync(join(here, 'package.json'), 'utf8'))
    return typeof manifest.version === 'string' ? manifest.version : '0.0.0'
  } catch {
    return '0.0.0'
  }
}

function sendJson(response, status, value) {
  const body = JSON.stringify(value)
  response.statusCode = status
  response.setHeader('content-type', 'application/json; charset=utf-8')
  response.setHeader('cache-control', 'no-store')
  response.end(body)
}

/** The web carrier services this plugin needs. */
export const inject = ['webServer']

/**
 * @param {import('cordis').Context} ctx
 * @param {{ refreshSeconds?: number, provider?: string, providers?: Record<string, unknown> }} config
 */
export function apply(ctx, config) {
  const monitor = createMonitor(ctx, config ?? {}, packageVersion())

  ctx.effect(() => monitor.start(), 'api-balance-monitor: poll loop')

  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: 'exact',
        path: SNAPSHOT_PATH,
        handler: async (request, response) => {
          if (request.method !== 'GET' && request.method !== 'HEAD') {
            response.setHeader('allow', 'GET, HEAD')
            sendJson(response, 405, { ok: false, error: { message: 'method not allowed' } })
            return
          }
          let url
          try {
            url = new URL(String(request.url ?? '/'), 'http://dsh.invalid')
          } catch {
            url = new URL('http://dsh.invalid/')
          }
          const force = url.searchParams.get('refresh') === '1'
          const provider = url.searchParams.get('provider')
          const session = url.searchParams.get('session') ?? undefined
          try {
            const payload =
              provider === null ? await monitor.refresh(force, session) : await monitor.select(provider, session)
            sendJson(response, 200, payload)
          } catch (failure) {
            sendJson(response, 500, {
              ok: false,
              error: { message: failure instanceof Error ? failure.message : String(failure) },
            })
          }
        },
      }),
    'api-balance-monitor: snapshot route',
  )
}
