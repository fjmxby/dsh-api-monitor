/**
 * Browser half of the API balance monitor.
 *
 * Two registrations share one store:
 *   - `conversation.session.header.utilities` → the always-visible pill;
 *   - `conversation.input.dock`               → the detail panel it opens.
 *
 * The pill is too narrow for a popover (the header clips overflow), so the
 * detail opens in the full-width strip above the composer instead of a
 * floating layer.
 *
 * All numbers arrive from the Host route; this module never reads a vendor or
 * a credential. A figure that could not be read is shown as unavailable with
 * its reason — never as zero.
 */

window.__ModuleLoader__.load({
  id: 'dsh-api-balance-monitor',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const SNAPSHOT_URL = '/plugins/api-balance-monitor/snapshot'
    const LOCALE_NAMESPACE = 'api-balance-monitor'
    const PANEL_ID = 'api-balance-monitor-panel'
    const FETCH_TIMEOUT_MS = 25_000

    // ------------------------------------------------------------ copy

    const DICTIONARY = {
      zh: {
        pillTitle: 'API 余额与用量',
        title: 'API 余额与用量',
        balance: '余额',
        quotaUsage: '额度使用',
        spend: '消耗',
        tokens: 'Token',
        toppedUp: '充值',
        granted: '赠送',
        today: '今日',
        todayShort: '今天',
        last7d: '近 7 天',
        last24h: '近 24 小时',
        lastHour: '本小时',
        session: '本会话',
        machineToday: '今日（本机）',
        input: '输入',
        output: '输出',
        cache: '缓存',
        cacheHit: '缓存命中',
        used: '已用',
        refresh: '刷新',
        close: '收起',
        loading: '读取中…',
        loadingDetail: '正在读取用量…',
        updated: '更新于',
        justNow: '刚刚',
        minutesAgo: '分钟前',
        hoursAgo: '小时前',
        rolling: '滚动',
        weekly: '本周',
        monthly: '本月',
        resetsAt: '重置',
        noData: '暂无数据',
        partial: '部分会话未统计',
        sourceModel: '跟随当前模型服务商',
        followModel: '跟随模型',
        sourcePinned: '已固定',
        sourceFallback: '回退到可用账号',
        fallbackTag: '回退',
        chartEmpty: '历史不足，继续运行即可积累曲线',
        spendNote: '按余额采样差值累加',
        sampled: '已采样',
        minutesUnit: '分钟',
        spendChart: '近 24 小时消耗',
        peak: '峰值',
        perHour: '/时',
        errPrefix: '读取失败',
        errNoEndpoint: '当前服务商没有已知的余额接口，可在插件行配置的 providers 里声明',
        errMissingCredential: '缺少凭据：',
        errNoAccount: '当前没有登录的 DeepSeek 账号',
        errUnauthorized: '密钥无效或已过期（HTTP 401/403）',
        errNotOnPlan: '该接口不在你的套餐内（HTTP 404）',
        errRateLimited: '请求过于频繁（HTTP 429）',
        timeout: '读取超时，可点刷新重试',
        tokenEstimate: '本机今日统计为尽力而为，会话被替换的部分可能重复计入',
      },
      en: {
        pillTitle: 'API balance and usage',
        title: 'API balance and usage',
        balance: 'Balance',
        quotaUsage: 'Quota used',
        spend: 'Spend',
        tokens: 'Tokens',
        toppedUp: 'Topped up',
        granted: 'Granted',
        today: 'Today',
        todayShort: 'today',
        last7d: 'Last 7 days',
        last24h: 'Last 24 hours',
        lastHour: 'This hour',
        session: 'This session',
        machineToday: 'Today (this device)',
        input: 'Input',
        output: 'Output',
        cache: 'Cache',
        cacheHit: 'Cache hit',
        used: 'Used',
        refresh: 'Refresh',
        close: 'Collapse',
        loading: 'Reading…',
        loadingDetail: 'Reading the current usage…',
        updated: 'Updated',
        justNow: 'just now',
        minutesAgo: 'min ago',
        hoursAgo: 'h ago',
        rolling: 'Rolling',
        weekly: 'Week',
        monthly: 'Month',
        resetsAt: 'resets',
        noData: 'No data yet',
        partial: 'some sessions not counted',
        sourceModel: 'Follows the current model provider',
        followModel: 'Follow model',
        sourcePinned: 'Pinned',
        sourceFallback: 'Fell back to an available account',
        fallbackTag: 'fallback',
        chartEmpty: 'Not enough history yet — the chart fills in as the plugin runs',
        spendNote: 'Summed from balance samples',
        sampled: 'sampled',
        minutesUnit: 'min',
        spendChart: 'Spend, last 24 hours',
        peak: 'peak',
        perHour: '/h',
        errPrefix: 'Read failed',
        errNoEndpoint: 'No known balance endpoint for this provider — declare one under providers',
        errMissingCredential: 'Missing credential: ',
        errNoAccount: 'No signed-in DeepSeek account',
        errUnauthorized: 'Key rejected or expired (HTTP 401/403)',
        errNotOnPlan: 'This endpoint is not on your plan (HTTP 404)',
        errRateLimited: 'Rate limited (HTTP 429)',
        timeout: 'Timed out — press Refresh to retry',
        tokenEstimate: 'The device-wide total is best effort; replaced events may be counted twice',
      },
    }

    /** Language tag for Intl and the built-in dictionary fallback. */
    function uiLang() {
      const tag = typeof document !== 'undefined' ? document.documentElement.lang : ''
      return tag && tag.length > 0 ? tag : 'en'
    }

    /** Local translator used when the client locale service is unavailable. */
    function fallbackTranslate(key) {
      const table = uiLang().toLowerCase().startsWith('zh') ? DICTIONARY.zh : DICTIONARY.en
      return table[key] ?? DICTIONARY.en[key] ?? key
    }

    // ------------------------------------------------------------ store

    const initialState = {
      payload: null,
      loading: true,
      error: null,
      open: false,
    }
    let state = initialState
    const listeners = new Set()
    let poller
    let activeRequest
    /** The Session this page follows; switching models re-reads its account. */
    let activeSession

    function emit(next) {
      state = { ...state, ...next }
      for (const listener of [...listeners]) listener()
    }

    function subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    }

    function getSnapshot() {
      return state
    }

    function readSnapshot(force, provider, sessionId) {
      if (typeof sessionId === 'string' && sessionId.length > 0) activeSession = sessionId
      const params = []
      if (force === true) params.push('refresh=1')
      if (typeof provider === 'string' && provider.length > 0) params.push(`provider=${encodeURIComponent(provider)}`)
      if (typeof activeSession === 'string' && activeSession.length > 0) {
        params.push(`session=${encodeURIComponent(activeSession)}`)
      }
      const url = params.length === 0 ? SNAPSHOT_URL : `${SNAPSHOT_URL}?${params.join('&')}`
      emit({ loading: true })
      // A stalled route must not leave the panel spinning forever.
      if (activeRequest !== undefined) activeRequest.abort()
      const controller = new AbortController()
      activeRequest = controller
      const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
      return fetch(url, {
        headers: { accept: 'application/json' },
        credentials: 'same-origin',
        signal: controller.signal,
      })
        .then((response) => {
          if (response.status === 401 || response.status === 403) {
            const failure = new Error('HTTP 401')
            failure.code = 'unauthorized'
            throw failure
          }
          if (!response.ok) {
            const failure = new Error(`HTTP ${response.status}`)
            failure.code = 'http'
            throw failure
          }
          return response.json()
        })
        .then((payload) => {
          emit({ payload, loading: false, error: null })
          return payload
        })
        .catch((failure) => {
          const aborted = failure?.name === 'AbortError'
          emit({
            loading: false,
            error: aborted ? 'timeout' : failure?.code === 'unauthorized' ? 'unauthorized' : String(failure?.message ?? failure),
          })
          return undefined
        })
        .finally(() => {
          clearTimeout(timer)
          if (activeRequest === controller) activeRequest = undefined
        })
    }

    function startPolling() {
      if (poller !== undefined) return () => {}
      const tick = () => {
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
        void readSnapshot(state.payload === null)
      }
      const timer = setInterval(tick, 60 * 1000)
      if (typeof document !== 'undefined') document.addEventListener('visibilitychange', tick)
      poller = () => {
        clearInterval(timer)
        if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', tick)
        poller = undefined
      }
      void readSnapshot(true)
      return poller
    }

    function setOpen(open) {
      emit({ open })
      if (open && state.payload === null) void readSnapshot(false)
    }

    // ------------------------------------------------------- formatting

    const SYMBOLS = { CNY: '\u00a5', USD: '$', HKD: 'HK$', EUR: '\u20ac', JPY: '\u00a5' }
    const ZERO_DECIMAL = new Set(['JPY'])

    function symbolOf(currency) {
      return SYMBOLS[currency] ?? `${currency} `
    }

    function moneyText(currency, value) {
      const number = Number(value)
      if (!Number.isFinite(number)) return '\u2014'
      const digits = ZERO_DECIMAL.has(currency) ? 0 : 2
      let body
      try {
        body = new Intl.NumberFormat(uiLang(), {
          minimumFractionDigits: digits,
          maximumFractionDigits: digits,
        }).format(Math.abs(number))
      } catch {
        body = Math.abs(number).toFixed(digits)
      }
      return `${number < 0 ? '-' : ''}${symbolOf(currency)}${body}`
    }

    function percentText(value) {
      const number = Number(value)
      if (!Number.isFinite(number)) return '\u2014'
      if (number > 0 && number < 1) return '<1%'
      return `${Math.round(number)}%`
    }

    function tokenText(value) {
      const number = Number(value)
      if (!Number.isFinite(number)) return '\u2014'
      if (number < 1000) return String(Math.round(number))
      if (number < 999_500) {
        const thousands = number / 1000
        return `${thousands < 10 ? thousands.toFixed(1) : String(Math.round(thousands))}k`
      }
      return `${(number / 1_000_000).toFixed(1)}M`
    }

    function two(value) {
      return String(value).padStart(2, '0')
    }

    /** A reset time with enough context to not read as "today" when it is not. */
    function resetText(iso, t) {
      const date = new Date(iso)
      if (Number.isNaN(date.getTime())) return '\u2014'
      const now = new Date()
      const clock = `${two(date.getHours())}:${two(date.getMinutes())}`
      if (date.toDateString() === now.toDateString()) return `${t('todayShort')} ${clock}`
      const days = (date.getTime() - now.getTime()) / 86_400_000
      if (days >= 0 && days < 7) {
        try {
          return `${new Intl.DateTimeFormat(uiLang(), { weekday: 'short' }).format(date)} ${clock}`
        } catch {
          return `${two(date.getMonth() + 1)}-${two(date.getDate())} ${clock}`
        }
      }
      return `${two(date.getMonth() + 1)}-${two(date.getDate())} ${clock}`
    }

    function ageText(timestamp, t) {
      if (!timestamp) return ''
      const minutes = Math.max(0, Math.round((Date.now() - timestamp) / 60_000))
      if (minutes < 1) return t('justNow')
      if (minutes < 60) return `${minutes} ${t('minutesAgo')}`
      return `${Math.round(minutes / 60)} ${t('hoursAgo')}`
    }

    /** Turn a raw Host failure into something a user can act on. */
    function explainError(raw, t) {
      if (raw === 'timeout') return t('timeout')
      if (raw === 'unauthorized') return t('errUnauthorized')
      const text = String(raw ?? '')
      if (/no known balance endpoint/i.test(text)) return t('errNoEndpoint')
      const credential = /missing credential:\s*(.+)$/i.exec(text)
      if (credential) return `${t('errMissingCredential')}${credential[1]}`
      if (/no signed-in/i.test(text)) return t('errNoAccount')
      if (/HTTP 401|HTTP 403/.test(text)) return t('errUnauthorized')
      if (/HTTP 404/.test(text)) return t('errNotOnPlan')
      if (/HTTP 429/.test(text)) return t('errRateLimited')
      if (/timeout|timed out|aborted/i.test(text)) return t('timeout')
      return text
    }

    /** Worst window percent decides the indicator colour. */
    function severityOf(payload) {
      if (payload === null || payload === undefined) return 'idle'
      if (payload.ok !== true) return 'error'
      const balance = payload.balance
      if (balance?.shape === 'windows') {
        const worst = balance.windows.reduce((max, window) => Math.max(max, Number(window.percent) || 0), 0)
        if (worst >= 90) return 'error'
        if (worst >= 70) return 'warn'
        return 'ok'
      }
      if (balance?.shape === 'money') {
        if (balance.isAvailable === false) return 'error'
        const totals = balance.wallets.map((wallet) => Number(wallet.total) || 0)
        if (totals.length === 0) return 'idle'
        if (totals.every((total) => total < 1)) return 'warn'
        return 'ok'
      }
      return 'idle'
    }

    function severityColor(severity) {
      if (severity === 'error') return 'var(--dsw-alias-state-error-primary)'
      if (severity === 'warn') return 'var(--dsw-alias-state-warn-primary)'
      if (severity === 'ok') return 'var(--dsw-alias-state-success-primary)'
      return 'var(--dsw-alias-state-idle-primary)'
    }

    // ----------------------------------------------------------- charts

    const RADIUS_CONTROL = 8
    const RADIUS_CARD = 16
    const HAIRLINE = '0.5px solid var(--dsw-alias-border-l1)'

    function barChart(values, options) {
      const width = 240
      const height = 34
      const gap = 2
      const count = values.length
      const slotWidth = count > 0 ? width / count : width
      const usable = Math.max(1, slotWidth - gap)
      const known = values.filter((value) => typeof value === 'number')
      const peak = known.length > 0 ? Math.max(...known) : 0
      const children = []
      values.forEach((value, index) => {
        if (typeof value !== 'number') return
        const ratio = peak > 0 ? value / peak : 0
        const barHeight = Math.max(value > 0 ? 2 : 0.6, ratio * (height - 4))
        children.push(
          h('rect', {
            key: index,
            x: index * slotWidth + gap / 2,
            y: height - barHeight,
            width: usable,
            height: barHeight,
            fill: value > 0 ? 'var(--dsw-alias-brand-primary)' : 'var(--dsw-alias-border-l2)',
            opacity: value > 0 ? 0.85 : 0.6,
          }),
        )
      })
      return h(
        'svg',
        {
          viewBox: `0 0 ${width} ${height}`,
          width: '100%',
          height,
          preserveAspectRatio: 'none',
          role: 'img',
          'aria-label': options?.summary ?? '',
          style: { display: 'block' },
        },
        children,
      )
    }

    function meter(percent) {
      const clamped = Math.max(0, Math.min(100, Number(percent) || 0))
      const fill =
        clamped >= 90
          ? 'var(--dsw-alias-state-error-primary)'
          : clamped >= 70
            ? 'var(--dsw-alias-state-warn-primary)'
            : 'var(--dsw-alias-brand-primary)'
      return h(
        'div',
        {
          style: {
            height: 6,
            borderRadius: 3,
            // border-l2 is visible in both themes; bg-layer-2 is pure white in light mode.
            background: 'var(--dsw-alias-border-l2)',
            overflow: 'hidden',
            flex: 1,
            minWidth: 60,
          },
        },
        h('div', {
          style: {
            width: `${clamped}%`,
            height: '100%',
            borderRadius: 3,
            background: fill,
          },
        }),
      )
    }

    // --------------------------------------------------------- sections

    function caption(text) {
      return h('div', { style: { fontSize: 11, color: 'var(--dsw-alias-label-secondary)', margin: '2px 0 4px' } }, text)
    }

    function row(label, value, tone) {
      return h(
        'div',
        {
          key: label,
          style: {
            display: 'flex',
            alignItems: 'baseline',
            justifyContent: 'space-between',
            gap: 12,
            padding: '2px 0',
          },
        },
        h('span', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: 12, flexShrink: 0 } }, label),
        h(
          'span',
          {
            style: {
              color: tone ?? 'var(--dsw-alias-label-primary)',
              fontSize: 12,
              fontVariantNumeric: 'tabular-nums',
              textAlign: 'right',
            },
          },
          value,
        ),
      )
    }

    function sectionTitle(text) {
      return h(
        'div',
        {
          style: {
            fontSize: 11,
            letterSpacing: '0.04em',
            textTransform: 'uppercase',
            color: 'var(--dsw-alias-label-secondary)',
            margin: '12px 0 4px',
          },
        },
        text,
      )
    }

    function windowLabel(window, t) {
      const key = String(window.key ?? '').toLowerCase()
      // Exact keys only: a substring match would relabel a vendor's own window
      // names by accident. The provider's own label is kept for anything else.
      if (key === 'rolling' || key === '5h') return `${t('rolling')} ${window.label ?? ''}`.trim()
      if (key === 'weekly') return t('weekly')
      if (key === 'monthly') return t('monthly')
      return window.label ?? window.key ?? '\u2014'
    }

    function balanceSection(payload, t) {
      const balance = payload.balance
      if (balance === null || balance === undefined) return null
      if (balance.shape === 'money') {
        return h(
          'div',
          { key: 'balance' },
          sectionTitle(t('balance')),
          balance.wallets.map((wallet) =>
            h(
              'div',
              {
                key: wallet.currency,
                style: { display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap', padding: '2px 0' },
              },
              h(
                'span',
                {
                  style: {
                    fontSize: 22,
                    fontWeight: 600,
                    fontVariantNumeric: 'tabular-nums',
                    color: 'var(--dsw-alias-label-primary)',
                  },
                },
                moneyText(wallet.currency, wallet.total),
              ),
              h(
                'span',
                { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary)' } },
                `${t('toppedUp')} ${moneyText(wallet.currency, wallet.toppedUp)} · ${t('granted')} ${moneyText(
                  wallet.currency,
                  wallet.granted,
                )}`,
              ),
            ),
          ),
        )
      }
      return h(
        'div',
        { key: 'balance' },
        sectionTitle(t('quotaUsage')),
        balance.windows.map((window) =>
          h(
            'div',
            {
              key: window.key,
              style: { display: 'flex', alignItems: 'center', gap: 10, padding: '3px 0', flexWrap: 'nowrap' },
            },
            h(
              'span',
              {
                style: {
                  fontSize: 12,
                  color: 'var(--dsw-alias-label-secondary)',
                  width: 52,
                  flexShrink: 0,
                  whiteSpace: 'nowrap',
                },
              },
              windowLabel(window, t),
            ),
            meter(window.percent),
            h(
              'span',
              {
                style: {
                  fontSize: 12,
                  width: 62,
                  textAlign: 'right',
                  fontVariantNumeric: 'tabular-nums',
                  color: 'var(--dsw-alias-label-primary)',
                  flexShrink: 0,
                  whiteSpace: 'nowrap',
                },
              },
              `${t('used')} ${percentText(window.percent)}`,
            ),
            window.resetsAt
              ? h(
                  'span',
                  {
                    style: {
                      fontSize: 11,
                      textAlign: 'right',
                      color: 'var(--dsw-alias-label-secondary)',
                      flexShrink: 0,
                      whiteSpace: 'nowrap',
                    },
                  },
                  `${t('resetsAt')} ${resetText(window.resetsAt, t)}`,
                )
              : null,
          ),
        ),
      )
    }

    function spendSection(payload, t) {
      const spend = payload.spend
      if (spend === null || spend === undefined) return null
      const currency = spend.currency
      const hourly = Array.isArray(spend.hourly) ? spend.hourly : []
      const known = hourly.filter((value) => typeof value === 'number')
      const peak = known.length > 0 ? Math.max(...known) : 0
      const spanHours = Number(payload.history?.spanHours) || 0
      const sampledText =
        spanHours >= 1
          ? `${Math.round(spanHours)}h`
          : `${Math.max(1, Math.round(spanHours * 60))}${t('minutesUnit')}`
      return h(
        'div',
        { key: 'spend' },
        sectionTitle(t('spend')),
        h(
          'div',
          { style: { display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'baseline', marginBottom: 8 } },
          h(
            'span',
            { style: { fontSize: 20, fontWeight: 600, fontVariantNumeric: 'tabular-nums' } },
            moneyText(currency, spend.today),
            h(
              'span',
              {
                style: { fontSize: 11, fontWeight: 400, marginLeft: 6, color: 'var(--dsw-alias-label-secondary)' },
              },
              t('today'),
            ),
          ),
          h(
            'span',
            { style: { fontSize: 13, color: 'var(--dsw-alias-label-secondary)' } },
            `${t('last7d')} ${moneyText(currency, spend.last7d)}`,
          ),
          h(
            'span',
            { style: { fontSize: 13, color: 'var(--dsw-alias-label-secondary)' } },
            `${t('lastHour')} ${moneyText(currency, spend.lastHour)}`,
          ),
        ),
        known.length >= 2
          ? h(
              'div',
              null,
              caption(
                peak > 0
                  ? `${t('spendChart')} · ${t('peak')} ${moneyText(currency, peak)}${t('perHour')}`
                  : t('spendChart'),
              ),
              barChart(hourly, { summary: `${t('spendChart')} · ${t('last7d')}` }),
            )
          : caption(t('chartEmpty')),
        caption(`${t('spendNote')} · ${t('sampled')} ${sampledText}`),
      )
    }

    function windowsTrendSection(payload, t) {
      const trend = payload.windowsTrend
      if (trend === null || trend === undefined) return null
      const hourly = Array.isArray(trend.hourly) ? trend.hourly : []
      const known = hourly.filter((value) => typeof value === 'number')
      const title = `${t('rolling')} ${trend.label ?? ''}`.trim()
      if (known.length < 3) {
        return h(
          'div',
          { key: 'trend' },
          sectionTitle(title),
          caption(`${t('chartEmpty')}`),
        )
      }
      return h(
        'div',
        { key: 'trend' },
        sectionTitle(title),
        caption(`${t('last24h')} · ${t('used')}%`),
        barChart(hourly, { summary: `${title} ${t('used')}` }),
      )
    }

    function tokenSection(payload, current, t) {
      const today = payload.tokens
      const lines = []
      if (current !== null && current !== undefined) {
        const prompt = (Number(current.uncachedInputTokens) || 0) + (Number(current.cacheReadTokens) || 0)
        const hit = prompt > 0 ? ((Number(current.cacheReadTokens) || 0) / prompt) * 100 : 0
        lines.push(
          row(
            t('session'),
            `${t('input')} ${tokenText(current.uncachedInputTokens)} · ${t('output')} ${tokenText(
              current.outputTokens,
            )} · ${t('cacheHit')} ${percentText(hit)}`,
          ),
        )
      }
      if (today !== null && today !== undefined) {
        lines.push(
          row(
            t('machineToday'),
            `${t('input')} ${tokenText(today.input)} · ${t('output')} ${tokenText(today.output)} · ${t('cache')} ${tokenText(
              (Number(today.cacheRead) || 0) + (Number(today.cacheWrite) || 0),
            )}`,
          ),
        )
        if (today.partial === true) lines.push(caption(t('partial')))
      }
      if (lines.length === 0) return null
      return h('div', { key: 'tokens' }, sectionTitle(t('tokens')), lines)
    }

    function providerTabs(payload, t) {
      const available = Array.isArray(payload?.available) ? payload.available : []
      if (available.length < 2) return null
      const activeId = payload?.provider?.source === 'pinned' ? payload.provider.id : 'auto'
      const items = [
        { id: 'auto', label: t('followModel') },
        ...available.map((entry) => ({ id: entry.id, label: entry.label ?? entry.id })),
      ]
      return h(
        'div',
        { style: { display: 'flex', gap: 6, flexWrap: 'wrap', margin: '8px 0 2px' } },
        items.map((item) => {
          const active = item.id === activeId
          return h(
            'button',
            {
              key: item.id,
              type: 'button',
              'aria-pressed': active,
              title: item.id === 'auto' ? t('sourceModel') : `${item.label} (${item.id})`,
              onClick: () => void readSnapshot(true, item.id),
              style: {
                appearance: 'none',
                cursor: 'pointer',
                fontSize: 11,
                lineHeight: '16px',
                padding: '2px 8px',
                borderRadius: RADIUS_CONTROL,
                border: active ? '0.5px solid var(--dsw-alias-brand-primary)' : HAIRLINE,
                background: active ? 'var(--dsw-alias-bg-layer-2)' : 'transparent',
                color: active ? 'var(--dsw-alias-label-primary)' : 'var(--dsw-alias-label-secondary)',
              },
            },
            item.label,
          )
        }),
      )
    }

    function sourceLine(payload, t) {
      if (payload?.provider === null || payload?.provider === undefined) return null
      const provider = payload.provider
      const reason =
        provider.source === 'config' || provider.source === 'pinned'
          ? t('sourcePinned')
          : provider.source === 'fallback'
            ? t('sourceFallback')
            : t('sourceModel')
      return h(
        'div',
        {
          style: {
            fontSize: 11,
            color: 'var(--dsw-alias-label-secondary)',
            marginTop: 10,
            display: 'flex',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
          },
        },
        h('span', null, `${reason}${provider.modelProvider ? ` · ${provider.modelProvider}` : ''}`),
        h('span', null, `${t('updated')} ${ageText(payload.fetchedAt, t)}`),
      )
    }

    // ------------------------------------------------------- components

    function useStore(sessionId) {
      const [value, setValue] = React.useState(getSnapshot)
      React.useEffect(() => subscribe(() => setValue(getSnapshot())), [])
      // The pill belongs to one Session: follow the model that Session answers
      // with, not the deployment default a different conversation may be using.
      React.useEffect(() => {
        if (typeof sessionId === 'string' && sessionId.length > 0) {
          void readSnapshot(false, undefined, sessionId)
        }
      }, [sessionId])
      return value
    }

    function secondaryButtonStyle() {
      return {
        appearance: 'none',
        border: HAIRLINE,
        background: 'transparent',
        color: 'var(--dsw-alias-label-secondary)',
        borderRadius: RADIUS_CONTROL,
        padding: '3px 9px',
        fontSize: 12,
        cursor: 'pointer',
        lineHeight: '16px',
        flexShrink: 0,
      }
    }

    function Pill(props) {
      const store = useStore(props.sessionId)
      const t = props.t
      const payload = store.payload
      const severity = severityOf(payload)
      const balance = payload?.balance
      const fellBack = payload?.provider?.source === 'fallback'
      let text = '\u2014'
      let detail = t('pillTitle')
      if (balance?.shape === 'money' && balance.wallets.length > 0) {
        const wallet = balance.wallets[0]
        text = moneyText(wallet.currency, wallet.total)
        detail = `${payload.provider?.label ?? t('pillTitle')} · ${moneyText(wallet.currency, wallet.total)}`
      } else if (balance?.shape === 'windows' && balance.windows.length > 0) {
        // The pill shows the shortest window — what is happening right now —
        // while the dot takes the colour of the worst one.
        const primary = balance.windows[0]
        text = `${primary.label ?? primary.key} ${t('used')} ${percentText(primary.percent)}`
        detail = `${payload.provider?.label ?? t('pillTitle')} · ${balance.windows
          .map((window) => `${windowLabel(window, t)} ${t('used')} ${percentText(window.percent)}`)
          .join(' · ')}`
      } else if (store.loading) {
        text = '\u2026'
      }
      if (fellBack) text = `\u21aa ${text}`
      const problem = store.error ?? payload?.error?.message
      if (problem !== null && problem !== undefined) detail = `${t('errPrefix')}: ${explainError(problem, t)}`
      else if (fellBack) detail = `${detail} · ${t('sourceFallback')}`
      return h(
        'button',
        {
          type: 'button',
          title: detail,
          'aria-label': `${t('pillTitle')} — ${text}`,
          'aria-expanded': store.open === true,
          'aria-controls': PANEL_ID,
          onClick: () => setOpen(!store.open),
          style: {
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            height: 22,
            padding: '0 8px',
            borderRadius: RADIUS_CONTROL,
            border: store.open ? '0.5px solid var(--dsw-alias-brand-primary)' : HAIRLINE,
            background: 'var(--dsw-alias-bg-layer-1)',
            color: store.open ? 'var(--dsw-alias-label-primary)' : 'var(--dsw-alias-label-secondary)',
            fontSize: 11,
            lineHeight: '20px',
            fontVariantNumeric: 'tabular-nums',
            cursor: 'pointer',
            whiteSpace: 'nowrap',
          },
        },
        h('span', {
          'aria-hidden': true,
          style: {
            width: 6,
            height: 6,
            borderRadius: 3,
            background: severityColor(severity),
            flexShrink: 0,
          },
        }),
        h('span', null, text),
      )
    }

    function Panel(props) {
      const store = useStore(props.sessionId)
      const t = props.t
      const payload = store.payload
      const currentTokens = props.useProjection?.('tokenUsage')
      const onKeyDown = React.useCallback((event) => {
        if (event.key !== 'Escape' || event.defaultPrevented) return
        const target = event.target
        const tag = target?.tagName
        if (tag === 'INPUT' || tag === 'TEXTAREA' || target?.isContentEditable === true) return
        setOpen(false)
      }, [])
      React.useEffect(() => {
        if (!store.open) return undefined
        document.addEventListener('keydown', onKeyDown)
        return () => document.removeEventListener('keydown', onKeyDown)
      }, [store.open, onKeyDown])

      if (!store.open) return null

      const severity = severityOf(payload)
      const problem = store.error ?? payload?.error?.message
      const fellBack = payload?.provider?.source === 'fallback'
      const body = []

      body.push(
        h(
          'div',
          { key: 'head', style: { display: 'flex', alignItems: 'center', gap: 8 } },
          h('span', {
            'aria-hidden': true,
            style: { width: 8, height: 8, borderRadius: 4, background: severityColor(severity), flexShrink: 0 },
          }),
          h(
            'span',
            { style: { fontSize: 13, fontWeight: 600, color: 'var(--dsw-alias-label-primary)' } },
            t('title'),
          ),
          payload?.provider?.label !== undefined
            ? h(
                'span',
                { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary)' } },
                `· ${payload.provider.label}`,
              )
            : null,
          fellBack
            ? h(
                'span',
                {
                  style: {
                    fontSize: 11,
                    color: 'var(--dsw-alias-state-warn-primary)',
                    border: '0.5px solid var(--dsw-alias-state-warn-primary)',
                    borderRadius: 4,
                    padding: '0 4px',
                    lineHeight: '14px',
                  },
                },
                t('fallbackTag'),
              )
            : null,
          h('span', { style: { flex: 1 } }),
          h(
            'button',
            { type: 'button', onClick: () => void readSnapshot(true), style: secondaryButtonStyle() },
            store.loading ? t('loading') : t('refresh'),
          ),
          h('button', { type: 'button', onClick: () => setOpen(false), style: secondaryButtonStyle() }, t('close')),
        ),
      )
      body.push(providerTabs(payload, t))
      if (payload === null && store.loading) {
        body.push(
          h(
            'div',
            {
              key: 'loading',
              'aria-live': 'polite',
              style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary)', padding: '10px 0 2px' },
            },
            t('loadingDetail'),
          ),
        )
      }
      if (payload !== null) {
        body.push(balanceSection(payload, t))
        body.push(spendSection(payload, t))
        body.push(windowsTrendSection(payload, t))
        body.push(tokenSection(payload, currentTokens, t))
      }
      if (problem !== null && problem !== undefined) {
        body.push(
          h(
            'div',
            {
              key: 'error',
              role: 'status',
              style: {
                marginTop: 10,
                fontSize: 12,
                color: 'var(--dsw-alias-state-error-primary)',
                wordBreak: 'break-word',
              },
            },
            `${t('errPrefix')}: ${explainError(problem, t)}`,
          ),
        )
      }
      if (payload === null && !store.loading && problem === null) {
        body.push(
          h(
            'div',
            { key: 'empty', style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary)' } },
            t('noData'),
          ),
        )
      }
      body.push(sourceLine(payload, t))
      return h(
        'section',
        {
          id: PANEL_ID,
          'aria-label': t('title'),
          style: {
            border: HAIRLINE,
            background: 'var(--dsw-alias-bg-layer-1)',
            borderRadius: RADIUS_CARD,
            padding: '10px 14px',
            margin: '0 auto',
            width: '100%',
            maxWidth: 860,
            maxHeight: 'min(360px, 45vh)',
            overflowY: 'auto',
            boxSizing: 'border-box',
            fontSize: 12,
            color: 'var(--dsw-alias-label-primary)',
          },
        },
        body,
      )
    }

    // ------------------------------------------------------------ plugin

    return {
      inject: ['slots'],
      apply(ctx) {
        let translate = fallbackTranslate
        try {
          const locale = ctx.get('locale')
          if (locale !== undefined && typeof locale.register === 'function' && typeof locale.bind === 'function') {
            ctx.effect(
              () => locale.register(LOCALE_NAMESPACE, { zh: DICTIONARY.zh, en: DICTIONARY.en }),
              'api-balance-monitor: dictionaries',
            )
            const bound = locale.bind(LOCALE_NAMESPACE)
            if (typeof bound === 'function') translate = (key) => bound(key)
          }
        } catch {
          // Locale is optional: the built-in dictionaries keep the panel working.
        }

        ctx.effect(() => startPolling(), 'api-balance-monitor: polling')

        ctx.slots.inject('conversation.session.header.utilities', () =>
          ctx.slots.register(
            {
              name: 'conversation.session.header.utilities',
              id: 'api-balance-monitor',
              order: 60,
            },
            (props) => h(Pill, { ...props, t: translate }),
          ),
        )

        ctx.slots.inject('conversation.input.dock', () =>
          ctx.slots.register(
            {
              name: 'conversation.input.dock',
              id: 'api-balance-monitor',
              order: 90,
            },
            (props) => h(Panel, { ...props, t: translate }),
          ),
        )
      },
    }
  },
})
