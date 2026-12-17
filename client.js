/**
 * Browser half of the API balance monitor.
 *
 * Two registrations share one store:
 *   - `conversation.session.header.utilities` → the always-visible pill;
 *   - `conversation.session.panel.section`     → a section in the right-side
 *     Session panel, beside Environment and the Context card.
 *
 * Clicking the pill opens the Session panel through its own header toggle when
 * it is closed and scrolls this section into view. The panel stays beside the
 * conversation, leaving the composer area untouched.
 *
 * All numbers arrive from the Host route; this module never reads a vendor or
 * a credential. A figure that could not be read is shown as unavailable with
 * its reason — never as zero.
 */

window.__ModuleLoader__.load({
  id: 'dsh-api-monitor',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const SNAPSHOT_URL = '/plugins/dsh-api-monitor/snapshot'
    const LOCALE_NAMESPACE = 'dsh-api-monitor'
    /** Session-panel section owned by this plugin. */
    const DETAIL_SECTION_ID = 'dsh-api-monitor'
    const DETAIL_SECTION_SELECTOR = `[data-session-panel-section="${DETAIL_SECTION_ID}"]`
    const DETAIL_FOCUS_ATTR = 'data-dsh-api-monitor-focus'
    const DETAIL_OPEN_ATTR = 'data-dsh-api-monitor-open'
    /** dsh-context's own section: kept as a header in the pill's solo view. */
    const CONTEXT_SECTION_ID = 'dsh-context'
    const DETAIL_CLOSE_MS = 500
    /** Right-sidebar tab type (legacy placement) and implementation id (slot key). */
    const TAB_KIND = 'api-balance-monitor'
    const TAB_ID = 'dsh-api-monitor'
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
        closePanel: '关闭面板（余额和上下文）',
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
        closePanel: 'Close the panel (balance and Context)',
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
    }
    let state = initialState
    const listeners = new Set()
    let poller
    let activeRequest
    /** The Session this page follows; switching models re-reads its account. */
    let activeSession
    /** Our section is on (its pill was clicked since the panel last opened). */
    let detailOpen = false
    /** Pill-solo mode: other sections are hidden except dsh-context's header. */
    let detailFocus = false
    let detailFocusStyle
    /** The × pinned to the Session panel's top-right corner (closes balance and Context). */
    let detailCloseButton = null
    /** Paints the × after a panel or switch change; set by the visibility effect. */
    let detailClosePaint = null
    /** Keep focus through the panel's close transition so Context cannot flash. */
    let detailClosingUntil = 0
    /**
     * Our own view of whether the Session panel is open. `aria-expanded` only
     * changes after React renders, so rapid pill presses must not branch on it:
     * every programmatic toggle updates this estimate immediately.
     */
    let detailPanelOpen = null
    /** Invalidates the close timer and mount poll left by an earlier press. */
    let detailVersion = 0
    /** True while our code calls the panel toggle (so the click listener knows). */
    let detailSelfClick = false
    /** The toggle element our current switch state belongs to (changes by Session). */
    let detailToggleId = null
    /** Last pill press; older state is re-read from the DOM once presses are not rapid. */
    let detailLastPress = 0
    /**
     * Root-level floating copy of the panel. Shown when the reader's balance
     * switch is on but the Session panel is not on screen (a global page such
     * as dsh-context's Context Insights, or another Conversation view).
     */
    let dockFloating = false
    const dockListeners = new Set()
    /** Last token projection seen in the Session section, reused by the floating copy. */
    let lastSeenSessionTokens
    /** Whether the Session-panel section was present at the last DOM check. */
    let sectionWasPresent = false
    /** The pill opened the floating copy on a view without the Session panel. */
    let detailMadeFloating = false
    /** The right-sidebar service adopted at activation; a saved sidebar tab still opens. */
    let sidebarRight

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

    function detailPanelToggle(sessionId) {
      return document.getElementById(`dsh-session-panel-toggle-${sessionId}`)
    }

    function detailSection() {
      return document.querySelector(DETAIL_SECTION_SELECTOR)
    }

    function detailCollapseButton() {
      const section = detailSection()
      return section === null ? null : section.querySelector('[data-section-collapse]')
    }

    /**
     * Two independent switches share one Session panel:
     *   - the panel's own toggle / Context card (dsh-context) opens Context;
     *   - this plugin's pill opens the balance section.
     * A CSS attribute hides this section until its pill is on, so a panel
     * opened from its own toggle never pulls the balance card in by accident.
     * In pill-solo mode (`detailFocus`) only dsh-context's title remains besides
     * this section; clicking that title hands the panel back to both.
     * Other sections' React state is never clicked or changed.
     */
    function ensureDetailStyle() {
      if (typeof document === 'undefined' || document.head?.appendChild === undefined) return
      if (detailFocusStyle !== undefined && detailFocusStyle.isConnected !== false) return
      const style = document.createElement('style')
      style.textContent =
        `html:not([${DETAIL_OPEN_ATTR}]) ${DETAIL_SECTION_SELECTOR} { display: none !important; }\n` +
        `html[${DETAIL_FOCUS_ATTR}] [data-session-panel-section]:not(${DETAIL_SECTION_SELECTOR}):not([data-session-panel-section="${CONTEXT_SECTION_ID}"])` +
        ' { display: none !important; }\n' +
        `html[${DETAIL_FOCUS_ATTR}] [data-session-panel-section="${CONTEXT_SECTION_ID}"] > div:nth-of-type(2)` +
        ' { display: none !important; }\n' +
        // A global page (Context Insights, …) has no Session panel column:
        // keep the balance panel afloat on the right and leave it room.
        'html[data-dsh-api-monitor-dock] [data-global-panel] { padding-right: 384px; }\n' +
        'html[data-dsh-api-monitor-dock] [data-global-panel] > * { min-width: 0; }\n' +
        // The × pinned to the Session panel's top-right corner (shown by paintCloseButton).
        '[data-dsh-api-monitor-close] { position: fixed; z-index: 60; display: none; align-items: center; justify-content: center;' +
        ' width: 24px; height: 24px; padding: 0; margin: 0; border: 0; border-radius: 6px; background: transparent;' +
        ' color: var(--dsw-alias-label-secondary); cursor: pointer; line-height: 1; }\n' +
        '[data-dsh-api-monitor-close]:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }\n' +
        // Chart motion, borrowed from dsh-context's own bar chart: the spend
        // bars rise in from the baseline, and the hovered column's dashed
        // outline fades in.
        '@keyframes dsh-api-monitor-bar-in { from { opacity: 0; transform: scaleY(0); } to { opacity: 1; transform: scaleY(1); } }\n' +
        '@keyframes dsh-api-monitor-outline-in { from { opacity: 0; } to { opacity: 1; } }\n' +
        '[data-hover-outline] { animation: dsh-api-monitor-outline-in 160ms ease-out; }\n' +
        '@media (prefers-reduced-motion: reduce) { [data-bar-in], [data-hover-outline] { animation: none !important; } }'
      document.head.appendChild(style)
      detailFocusStyle = style
    }

    function setDetailOpen(on) {
      if (typeof document === 'undefined' || document.documentElement === undefined) return
      detailOpen = on
      if (on) {
        ensureDetailStyle()
        document.documentElement.setAttribute(DETAIL_OPEN_ATTR, '')
      } else {
        document.documentElement.removeAttribute(DETAIL_OPEN_ATTR)
      }
      if (typeof detailClosePaint === 'function') detailClosePaint()
    }

    function setDetailFocus(on) {
      if (typeof document === 'undefined' || document.documentElement === undefined) return
      detailFocus = on
      if (on) {
        ensureDetailStyle()
        document.documentElement.setAttribute(DETAIL_FOCUS_ATTR, '')
      } else {
        document.documentElement.removeAttribute(DETAIL_FOCUS_ATTR)
      }
    }

    function setDockFloating(on) {
      if (dockFloating === on) return
      dockFloating = on
      if (typeof document !== 'undefined' && document.documentElement !== undefined) {
        if (on) document.documentElement.setAttribute('data-dsh-api-monitor-dock', '')
        else document.documentElement.removeAttribute('data-dsh-api-monitor-dock')
      }
      for (const listener of [...dockListeners]) listener()
    }

    /** Close the floating copy from its own title bar (no pill on global pages). */
    function closeDock() {
      setDetailOpen(false)
      setDetailFocus(false)
      setDockFloating(false)
      detailMadeFloating = false
    }

    /**
     * The × in the Session panel's top-right corner: switches the balance
     * section off and closes the whole panel, dsh-context's Context section
     * included. A docked panel is closed through its own toggle; an overlay
     * panel has already dismissed itself on the pointerdown that started this
     * click (the × sits outside the panel), so only the switches are reset.
     */
    function closeDetailPanel() {
      if (typeof document === 'undefined') return
      const toggle = document.querySelector('[id^="dsh-session-panel-toggle-"]')
      detailVersion += 1
      detailLastPress = 0
      detailClosingUntil = 0
      const wasFocus = detailFocus
      setDetailOpen(false)
      detailPanelOpen = false
      detailMadeFloating = false
      if (toggle !== null && toggle.getAttribute('aria-expanded') === 'true') {
        if (wasFocus) {
          // Solo view: keep Context hidden through the close transition, as
          // the pill does when it retracts the panel.
          detailClosingUntil = Date.now() + DETAIL_CLOSE_MS
          const version = detailVersion
          setTimeout(() => {
            if (version === detailVersion) setDetailFocus(false)
          }, DETAIL_CLOSE_MS)
        } else {
          setDetailFocus(false)
        }
        detailSelfClick = true
        try {
          toggle.click()
        } finally {
          detailSelfClick = false
        }
      } else {
        setDetailFocus(false)
      }
      if (typeof detailClosePaint === 'function') detailClosePaint()
    }

    function useDockFloating() {
      const [value, setValue] = React.useState(dockFloating)
      React.useEffect(() => {
        const listener = () => setValue(dockFloating)
        dockListeners.add(listener)
        listener()
        return () => {
          dockListeners.delete(listener)
        }
      }, [])
      return value
    }

    /**
     * The pill toggles this plugin's view without touching dsh-context:
     *   - panel closed → open it with the balance section alone;
     *   - panel already open from Context → add the balance section, both show;
     *   - both showing → hide only the balance section, Context stays;
     *   - balance alone → retract the panel; focus is kept until its close
     *     transition ends so Context never flashes through.
     */
    function openDetail(sessionId) {
      if (typeof document === 'undefined' || typeof sessionId !== 'string' || sessionId.length === 0) return
      ensureDetailStyle()
      let toggle = detailPanelToggle(sessionId)
      // The pill's session prop can lag one frame behind a Session switch.
      // Fall back to the toggle actually on screen (there is only one header).
      if (toggle === null) toggle = document.querySelector('[id^="dsh-session-panel-toggle-"]')
      if (toggle === null) return
      if (toggle.getAttribute('aria-disabled') === 'true') {
        // The Session panel has no seat in this view (trajectory, Context, …):
        // the pill switches the floating copy of the balance panel instead.
        detailLastPress = Date.now()
        if (detailOpen) {
          setDetailOpen(false)
          setDetailFocus(false)
          setDockFloating(false)
          detailMadeFloating = false
        } else {
          setDetailOpen(true)
          setDetailFocus(true)
          setDockFloating(true)
          detailMadeFloating = true
        }
        return
      }
      if (detailToggleId !== toggle.id) {
        // A different Session owns the panel now: drop every switch and timer
        // left over from the previous Session before reading this one.
        detailToggleId = toggle.id
        detailVersion += 1
        detailClosingUntil = 0
        detailPanelOpen = null
        detailOpen = false
        detailFocus = false
        detailMadeFloating = false
        detailLastPress = 0
        setDetailOpen(false)
        setDetailFocus(false)
      }
      // Only trust aria-expanded before our first press; after that the
      // estimate is updated synchronously on every press, even when React has
      // not painted the previous state yet.
      if (detailPanelOpen === null || Date.now() - detailLastPress > 300) {
        detailPanelOpen = toggle.getAttribute('aria-expanded') === 'true'
      }
      detailLastPress = Date.now()
      const isOpen = detailPanelOpen
      const button = detailCollapseButton()
      const oursExpanded = button !== null && button.getAttribute('aria-expanded') === 'true'

      // A press invalidates timers and mount polls left by earlier presses.
      detailVersion += 1
      const version = detailVersion

      if (!isOpen && detailOpen) {
        // The Session panel is already closed although our balance switch is
        // still on. An overlay panel — one with no room to dock, e.g. while a
        // right sidebar is open — closes itself on the pointerdown that
        // starts a click outside it, and the pill is outside. That press was
        // the reader turning the balance off: finish the job here rather
        // than reopening the panel below.
        setDetailOpen(false)
        setDetailFocus(false)
        detailPanelOpen = false
        detailClosingUntil = 0
        return
      }

      if (isOpen && detailOpen) {
        if (button !== null && !oursExpanded) {
          // The reader collapsed our section by its own title; put it back
          // instead of treating the press as "close".
          button.click()
          detailSection()?.scrollIntoView?.({ block: 'nearest' })
          return
        }
        if (detailFocus) {
          // Close the panel first, then lift focus only after its transition.
          setDetailOpen(false)
          detailPanelOpen = false
          detailClosingUntil = Date.now() + DETAIL_CLOSE_MS
          detailSelfClick = true
          try {
            toggle.click()
          } finally {
            detailSelfClick = false
          }
          setTimeout(() => {
            if (version === detailVersion) setDetailFocus(false)
          }, DETAIL_CLOSE_MS)
        } else {
          // Context stays open; only our own section is switched off.
          setDetailOpen(false)
        }
        return
      }

      if (isOpen) {
        // The Context view was already open: show ours alongside it.
        setDetailOpen(true)
        if (button !== null && !oursExpanded) button.click()
        detailSection()?.scrollIntoView?.({ block: 'nearest' })
        return
      }

      // Opening from a closed panel: a previous close transition is obsolete.
      detailClosingUntil = 0
      setDetailOpen(true)
      setDetailFocus(true)
      detailPanelOpen = true
      detailSelfClick = true
      try {
        toggle.click()
      } finally {
        detailSelfClick = false
      }
      // The panel mounts asynchronously after its toggle changes; wait briefly
      // for this section before scrolling it into view.
      let tries = 0
      const waitForSection = () => {
        if (version !== detailVersion) return
        if (detailSection() !== null) {
          const current = detailCollapseButton()
          if (current !== null && current.getAttribute('aria-expanded') !== 'true') current.click()
          detailSection()?.scrollIntoView?.({ block: 'nearest' })
          if (typeof detailClosePaint === 'function') detailClosePaint()
          return
        }
        tries += 1
        if (tries < 20) setTimeout(waitForSection, 40)
      }
      setTimeout(waitForSection, 0)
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

    /** "12-17 10:00" for one hourly bucket of a series ending at `now`. */
    function bucketTimeLabel(now, index, count) {
      const end = Number(now) - (count - 1 - index) * 3600 * 1000
      const date = new Date(Number.isFinite(end) ? end : Date.now())
      return `${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}:00`
    }

    /**
     * Hourly bars. Every slot carries a full-height neutral track whose top is
     * the series peak, with the value bar drawn in front — so the peak stays
     * visible even when the tallest bar is at the very end. Hovering a slot
     * shows its hour and amount in a tooltip; a null bucket reads "no data".
     */
    function TrendChart(props) {
      const values = Array.isArray(props.values) ? props.values : []
      const [hover, setHover] = React.useState(null)
      const width = 240
      const height = props.height ?? 44
      const gap = 3
      const count = values.length
      const slotWidth = count > 0 ? width / count : width
      const usable = Math.max(1, slotWidth - gap)
      const known = values.filter((value) => typeof value === 'number')
      const peak = known.length > 0 ? Math.max(0, ...known) : 0
      const bars = []
      values.forEach((value, index) => {
        const numeric = typeof value === 'number'
        const ratio = peak > 0 && numeric ? Math.min(1, value / peak) : 0
        const barHeight = numeric && value > 0 ? Math.max(2, ratio * height) : 0
        const x = index * slotWidth + gap / 2
        const tipText = typeof props.labelFor === 'function' ? props.labelFor(index) : undefined
        const radius = Math.min(3, usable / 2)
        bars.push(
          h(
            'g',
            {
              key: index,
              'aria-label': tipText,
              onMouseEnter: () => setHover(index),
              onMouseLeave: () => setHover((current) => (current === index ? null : current)),
            },
            // The gray track is the peak reference; a bucket without a sample
            // keeps it dimmer so it still reads as a gap.
            h('rect', {
              x,
              y: 0,
              width: usable,
              height,
              rx: radius,
              fill: 'var(--dsw-alias-border-l2)',
              opacity: numeric ? 0.55 : 0.25,
            }),
            barHeight > 0
              ? h('rect', {
                  x,
                  y: height - barHeight,
                  width: usable,
                  height: barHeight,
                  rx: radius,
                  fill: 'var(--dsw-alias-brand-primary)',
                  opacity: 0.9,
                  // The spend chart's bars rise and fade in once, like the
                  // Context chart's own columns; the track stays put.
                  ...(props.animate === true
                    ? {
                        'data-bar-in': '',
                        style: {
                          transformOrigin: `${x + usable / 2}px ${height}px`,
                          animation: `dsh-api-monitor-bar-in 350ms cubic-bezier(.4, 0, .2, 1) ${Math.min(index, 20) * 15}ms backwards`,
                        },
                      }
                    : {}),
                })
              : null,
            // Like the Context chart: the column under the pointer wears a
            // dashed rounded outline that fades in, on top of the tooltip.
            hover === index
              ? h('rect', {
                  'data-hover-outline': '',
                  x: x + 0.5,
                  y: 0.5,
                  width: Math.max(1, usable - 1),
                  height: Math.max(1, height - 1),
                  rx: Math.max(0, radius - 0.5),
                  fill: 'none',
                  stroke: 'var(--dsw-alias-brand-primary)',
                  strokeWidth: 1,
                  strokeDasharray: '3 2.5',
                  strokeLinecap: 'round',
                  pointerEvents: 'none',
                })
              : null,
          ),
        )
      })
      const tooltip = hover !== null && typeof props.labelFor === 'function' ? props.labelFor(hover) : null
      const anchor = hover === null ? 0 : ((hover + 0.5) / Math.max(1, count)) * 100
      return h(
        'div',
        { style: { position: 'relative' } },
        h(
          'svg',
          {
            viewBox: `0 0 ${width} ${height}`,
            width: '100%',
            height,
            preserveAspectRatio: 'none',
            role: 'img',
            'aria-label': props.summary ?? '',
            style: { display: 'block' },
            onMouseLeave: () => setHover(null),
          },
          bars,
        ),
        tooltip === null
          ? null
          : h(
              'div',
              {
                role: 'tooltip',
                style: {
                  position: 'absolute',
                  bottom: 'calc(100% + 4px)',
                  left: `clamp(66px, ${anchor}%, calc(100% - 66px))`,
                  transform: 'translateX(-50%)',
                  whiteSpace: 'nowrap',
                  pointerEvents: 'none',
                  zIndex: 3,
                  fontSize: 11,
                  lineHeight: '16px',
                  padding: '3px 8px',
                  borderRadius: 6,
                  border: HAIRLINE,
                  background: 'var(--dsw-alias-bg-layer-2)',
                  color: 'var(--dsw-alias-label-primary)',
                  boxShadow: '0 4px 14px rgba(0, 0, 0, 0.35)',
                },
              },
              tooltip,
            ),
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
            minWidth: 40,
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
              // The reset time is allowed to drop to its own line when the
              // panel is at its 300px minimum (or the copy is longer in
              // English) instead of pushing a horizontal scrollbar into it.
              style: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', columnGap: 8, rowGap: 2, padding: '3px 0' },
            },
            h(
              'span',
              {
                style: {
                  fontSize: 12,
                  color: 'var(--dsw-alias-label-secondary)',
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
                      marginLeft: 'auto',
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
      const fetchedAt = Number(payload.fetchedAt) || Date.now()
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
              h(TrendChart, {
                values: hourly,
                summary: `${t('spendChart')} · ${t('last7d')}`,
                animate: true,
                labelFor: (index) => {
                  const value = hourly[index]
                  const when = bucketTimeLabel(fetchedAt, index, hourly.length)
                  return typeof value === 'number'
                    ? `${when} · ${t('spend')} ${moneyText(currency, value)}`
                    : `${when} · ${t('noData')}`
                },
              }),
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
      const peak = Math.max(...known)
      const fetchedAt = Number(payload.fetchedAt) || Date.now()
      return h(
        'div',
        { key: 'trend' },
        sectionTitle(title),
        caption(`${t('last24h')} · ${t('used')}% · ${t('peak')} ${percentText(peak)}`),
        h(TrendChart, {
          values: hourly,
          summary: `${title} ${t('used')}`,
          labelFor: (index) => {
            const value = hourly[index]
            const when = bucketTimeLabel(fetchedAt, index, hourly.length)
            return typeof value === 'number'
              ? `${when} · ${t('used')} ${percentText(value)}`
              : `${when} · ${t('noData')}`
          },
        }),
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
          onClick: () => openDetail(props.sessionId),
          style: {
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            height: 22,
            padding: '0 8px',
            borderRadius: RADIUS_CONTROL,
            border: HAIRLINE,
            background: 'var(--dsw-alias-bg-layer-1)',
            color: 'var(--dsw-alias-label-secondary)',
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
      // On a global page the Session projection is out of reach: the floating
      // copy reuses the last figure the Session section displayed.
      const projectedTokens = props.useProjection ? props.useProjection('tokenUsage') : undefined
      const currentTokens = projectedTokens ?? props.cachedTokens
      if (currentTokens !== null && currentTokens !== undefined) lastSeenSessionTokens = currentTokens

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
          payload?.provider?.label !== undefined
            ? h(
                'span',
                { style: { fontSize: 12, fontWeight: 600, color: 'var(--dsw-alias-label-primary)' } },
                payload.provider.label,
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
      const sidebar = props.variant === 'sidebar'
      return h(
        'section',
        {
          'aria-label': t('title'),
          style: {
            ...(sidebar
              ? { height: '100%', minHeight: '100%', overflowY: 'auto', padding: '12px 14px 18px' }
              : { padding: '2px 6px 4px' }),
            width: '100%',
            boxSizing: 'border-box',
            fontSize: 12,
            color: 'var(--dsw-alias-label-primary)',
          },
        },
        body,
      )
    }

    /**
     * Stand-in copy of the balance panel for pages that do not render the
     * Session panel (dsh-context's Context Insights, Plugins, …). Root-level,
     * always mounted: it shows itself while the reader's balance switch is on
     * and the Session section is not on screen.
     */
    function FloatingDetail(props) {
      const visible = useDockFloating()
      const t = props.t
      if (!visible) return null
      const sessionId = typeof activeSession === 'string' ? activeSession : undefined
      return h(
        'aside',
        {
          'aria-label': t('title'),
          'data-dsh-api-monitor-float': '',
          style: {
            position: 'fixed',
            top: 68,
            right: 16,
            bottom: 16,
            width: 360,
            maxWidth: 'calc(100vw - 32px)',
            zIndex: 40,
            boxSizing: 'border-box',
            display: 'flex',
            flexDirection: 'column',
            borderRadius: 14,
            border: HAIRLINE,
            background: 'var(--dsw-alias-bg-layer-1)',
            boxShadow: '0 16px 48px rgba(0, 0, 0, 0.5)',
            overflow: 'hidden',
            fontSize: 12,
            color: 'var(--dsw-alias-label-primary)',
          },
        },
        h(
          'div',
          {
            style: {
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '10px 10px 8px 14px',
              flexShrink: 0,
              borderBottom: HAIRLINE,
            },
          },
          h('span', { style: { fontSize: 13, fontWeight: 600 } }, t('title')),
          h('span', { style: { flex: 1 } }),
          h(
            'button',
            {
              type: 'button',
              title: t('close'),
              onClick: () => closeDock(),
              style: { ...secondaryButtonStyle(), padding: '2px 8px' },
            },
            t('close'),
          ),
        ),
        h(
          'div',
          { style: { overflowY: 'auto', flex: 1, minHeight: 0, padding: '2px 10px 14px' } },
          h(Panel, { t, sessionId, cachedTokens: lastSeenSessionTokens }),
        ),
      )
    }

    // ------------------------------------------------------------ plugin

    return {
      inject: ['slots', 'locale', 'sidebarRight', 'sidebarRightTabs'],
      apply(ctx) {
        let translate = fallbackTranslate
        try {
          const locale = ctx.get('locale')
          if (locale !== undefined && typeof locale.register === 'function' && typeof locale.bind === 'function') {
            ctx.effect(
              () => locale.register(LOCALE_NAMESPACE, { zh: DICTIONARY.zh, en: DICTIONARY.en }),
              'dsh-api-monitor: dictionaries',
            )
            const bound = locale.bind(LOCALE_NAMESPACE)
            if (typeof bound === 'function') translate = (key) => bound(key)
          }
        } catch {
          // Locale is optional: the built-in dictionaries keep the panel working.
        }

        ctx.effect(() => startPolling(), 'dsh-api-monitor: polling')

        // Keep the two independent switches in step:
        //   - closing the panel by any other route resets both of our flags;
        //   - while our solo view is on, clicking dsh-context's title exits
        //     focus mode (keeping it expanded if it already was) so both show.
        ctx.effect(() => {
          if (typeof document === 'undefined') return
          ensureDetailStyle()

          // The × at the Session panel's top-right corner. It lives on the
          // body (not inside the panel) so the panel's scroll and its slide-in
          // animation cannot carry it away; its place is read from the panel's
          // own box each time the panel or the window changes.
          const paintCloseButton = () => {
            const button = detailCloseButton
            if (button === null || button === undefined) return
            const label = translate('closePanel')
            button.setAttribute('aria-label', label)
            button.title = label
            const panel = detailOpen ? document.querySelector('[data-session-panel]') : null
            if (panel === null || typeof panel.getBoundingClientRect !== 'function') {
              button.style.display = 'none'
              return
            }
            const rect = panel.getBoundingClientRect()
            // clientWidth leaves out the scrollbar gutter and the border, so
            // the × sits inside the content edge, level with the first title row.
            // It is inset a little further from the corner: floating page tools
            // living at the viewport's top-right corner (a translation
            // extension's button, say) would otherwise sit on top of the × and
            // swallow the click. 40px clears that strip and still reads as the
            // corner of the header.
            const contentRight = rect.left + panel.clientWidth
            button.style.display = 'inline-flex'
            button.style.top = `${Math.round(rect.top + 6)}px`
            button.style.left = `${Math.round(contentRight - 6 - 24 - 40)}px`
          }
          const ensureCloseButton = () => {
            if (detailCloseButton !== null) return
            if (typeof document.body === 'undefined' || document.body === null || typeof document.body.appendChild !== 'function') return
            const button = document.createElement('button')
            button.type = 'button'
            button.setAttribute('data-dsh-api-monitor-close', '')
            button.setAttribute('aria-label', translate('closePanel'))
            button.title = translate('closePanel')
            button.innerHTML =
              '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" style="display:block"><path d="M2.2 2.2l7.6 7.6M9.8 2.2l-7.6 7.6" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>'
            button.addEventListener('click', closeDetailPanel)
            document.body.appendChild(button)
            detailCloseButton = button
          }
          ensureCloseButton()
          detailClosePaint = paintCloseButton
          const onPanelResize = () => paintCloseButton()
          if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
            window.addEventListener('resize', onPanelResize)
          }

          const syncPanelState = () => {
            paintCloseButton()
            if (Date.now() < detailClosingUntil) return
            const toggle = document.querySelector('[id^="dsh-session-panel-toggle-"]')
            if (toggle === null || toggle.getAttribute('aria-disabled') === 'true') {
              // No conversation header is on screen: the main area shows a
              // global page (Context Insights, Plugins, …), or the Session panel
              // has no seat in this Conversation view (trajectory, Context, …).
              // Keep the reader's balance switch instead of dropping it; the
              // floating copy of the panel stands in for the Session section.
              if (detailOpen) setDockFloating(true)
              return
            }
            setDockFloating(false)
            const open = toggle !== null && toggle.getAttribute('aria-expanded') === 'true'
            if (toggle !== null) {
              if (detailToggleId === null) detailToggleId = toggle.id
              else if (detailToggleId !== toggle.id) {
                // A Session switch happened without a pill press: start the
                // new Session with this plugin's switch off instead of leaving
                // the previous Session's solo state on the shared panel.
                detailToggleId = toggle.id
                detailVersion += 1
                detailClosingUntil = 0
                detailOpen = false
                detailFocus = false
                detailMadeFloating = false
                setDetailOpen(false)
                setDetailFocus(false)
              }
            }
            detailPanelOpen = open
            if (!open && detailOpen && detailMadeFloating) {
              // The pill opened the floating copy on a view that has no Session
              // panel; now that a Chat view is back, show the panel alone as
              // that press intended instead of dropping the balance panel.
              detailMadeFloating = false
              detailPanelOpen = true
              detailLastPress = Date.now()
              detailVersion += 1
              detailSelfClick = true
              try {
                toggle.click()
              } finally {
                detailSelfClick = false
              }
              return
            }
            if (!open) {
              if (detailFocus) setDetailFocus(false)
              if (detailOpen) setDetailOpen(false)
            } else if (detailSection() === null) {
              // The panel has just been opened and our section is still
              // mounting: re-check shortly instead of dropping the switch on
              // a transient frame.
              const version = detailVersion
              setTimeout(() => {
                if (version === detailVersion) syncPanelState()
              }, 150)
            }
          }
          const onClick = (event) => {
            const target = event?.target
            if (target !== null && target !== undefined && typeof target.closest === 'function') {
              if (detailFocus) {
                const collapse = target.closest('[data-section-collapse]')
                const owner = collapse === null ? null : collapse.closest('[data-session-panel-section]')
                const id = owner === null ? null : owner.getAttribute('data-session-panel-section')
                if (id !== null && id !== DETAIL_SECTION_ID) {
                  // The reader asked for another section while ours was alone.
                  // Leave an already-expanded Context expanded (prevent the same
                  // click from collapsing it); a collapsed one expands normally.
                  const wasExpanded = collapse.getAttribute('aria-expanded') === 'true'
                  setDetailFocus(false)
                  if (wasExpanded && typeof event.preventDefault === 'function') {
                    event.preventDefault()
                    event.stopPropagation()
                    event.stopImmediatePropagation?.()
                  }
                }
              }
              if (!detailSelfClick) {
                const toggleHit = target.closest('[id^="dsh-session-panel-toggle-"]')
                if (toggleHit !== null) {
                  // The panel's own toggle will flip its state immediately in
                  // the store, while aria-expanded repaints a tick later. Keep
                  // our estimate ahead of that repaint so a quick pill press
                  // right after does not read the stale attribute.
                  // Prefer our estimate: a pill press just before this click
                  // may already have toggled the store without repainting.
                  const wasOpen = detailPanelOpen === null
                    ? toggleHit.getAttribute('aria-expanded') === 'true'
                    : detailPanelOpen
                  if (wasOpen && detailFocus) {
                    // The reader is in the pill-solo view and pressed the
                    // Session panel's own toggle: they want the full panel
                    // (dsh-context and the rest) back beside the balance
                    // section, not a closed panel. Keep the panel open and
                    // lift focus mode instead of letting this click collapse it.
                    event.preventDefault()
                    event.stopPropagation()
                    event.stopImmediatePropagation?.()
                    detailPanelOpen = true
                    detailVersion += 1
                    detailClosingUntil = 0
                    detailLastPress = 0
                    setDetailFocus(false)
                    // A Context section the reader had folded away comes back
                    // expanded: this press is how they ask for Context again.
                    const contextButton = document.querySelector(
                      `[data-session-panel-section="${CONTEXT_SECTION_ID}"] [data-section-collapse]`,
                    )
                    if (contextButton !== null && contextButton.getAttribute('aria-expanded') !== 'true') {
                      contextButton.click()
                    }
                  } else if (wasOpen && detailOpen) {
                    // Balance and Context are both showing and the reader pressed
                    // the Session panel's own toggle: turn off the Context panel
                    // (dsh-context), not the whole Session panel. Back to the
                    // balance-only view with our switch still on.
                    event.preventDefault()
                    event.stopPropagation()
                    event.stopImmediatePropagation?.()
                    detailPanelOpen = true
                    detailVersion += 1
                    detailClosingUntil = 0
                    detailLastPress = 0
                    setDetailFocus(true)
                  } else {
                    detailPanelOpen = !wasOpen
                    if (!wasOpen && (detailFocus || detailOpen)) {
                      // Opening the panel by its own toggle means a Context
                      // view: drop any leftover solo/balance switch right away
                      // (for example while a previous close transition is still
                      // waiting) instead of showing the balance for a moment.
                      detailVersion += 1
                      detailClosingUntil = 0
                      detailOpen = false
                      detailFocus = false
                      setDetailOpen(false)
                      setDetailFocus(false)
                    }
                  }
                }
              }
            }
            setTimeout(syncPanelState, 350)
          }
          const onKeyDown = (event) => {
            // Escape can close an overlay Session panel without a click.
            if (event.key === 'Escape' && detailFocus) setTimeout(syncPanelState, 350)
          }
          document.addEventListener('click', onClick, true)
          document.addEventListener('keydown', onKeyDown, true)
          // View switches that are not clicks (keyboard shortcuts, programmatic
          // navigation) still unmount/mount our section: watch for that change
          // so the Session section and the floating copy hand over in place.
          // Debounced: while streaming, the chat DOM changes many times a second.
          let dockTimer = 0
          const checkSection = () => {
            dockTimer = 0
            paintCloseButton()
            if (!detailOpen && !dockFloating) return
            const present = detailSection() !== null
            if (present === sectionWasPresent) return
            sectionWasPresent = present
            syncPanelState()
          }
          let observer
          if (typeof MutationObserver !== 'undefined' && typeof document.body !== 'undefined') {
            observer = new MutationObserver(() => {
              if (dockTimer !== 0) return
              if (!detailOpen && !dockFloating) return
              dockTimer = setTimeout(checkSection, 150)
            })
            observer.observe(document.body, { childList: true, subtree: true })
          }
          return () => {
            document.removeEventListener('click', onClick, true)
            document.removeEventListener('keydown', onKeyDown, true)
            if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
              window.removeEventListener('resize', onPanelResize)
            }
            observer?.disconnect()
            if (dockTimer !== 0) clearTimeout(dockTimer)
            setDetailFocus(false)
            setDetailOpen(false)
            setDockFloating(false)
            detailMadeFloating = false
            detailPanelOpen = null
            detailToggleId = null
            detailLastPress = 0
            detailVersion += 1
            detailClosePaint = null
            detailCloseButton?.remove?.()
            detailCloseButton = null
            detailFocusStyle?.remove?.()
            detailFocusStyle = undefined
          }
        }, 'dsh-api-monitor: panel visibility')

        // Keep the right-sidebar tab working too: earlier versions opened the
        // detail there, and a saved layout may still carry that tab. A restored
        // tab with an unregistered kind would show an empty fallback instead.
        const sidebarRightTabs = ctx.get('sidebarRightTabs')
        const sidebarRightService = ctx.get('sidebarRight')
        if (
          sidebarRightTabs !== undefined &&
          sidebarRightTabs !== null &&
          typeof sidebarRightTabs.register === 'function' &&
          sidebarRightService !== undefined &&
          sidebarRightService !== null &&
          typeof sidebarRightService.openTab === 'function'
        ) {
          sidebarRight = sidebarRightService
          ctx.effect(
            () =>
              sidebarRightTabs.register({
                id: TAB_ID,
                kind: TAB_KIND,
                priority: 'extension',
                title: () => translate('title'),
              }),
            'dsh-api-monitor: sidebar tab type',
          )
          ctx.slots.inject('sidebar.right.pane.tab', () =>
            ctx.slots.register(
              {
                name: 'sidebar.right.pane.tab',
                key: TAB_ID,
              },
              (props) => h(Panel, { ...props, t: translate, variant: 'sidebar' }),
            ),
          )
        }

        // Same host as the Context card: a section in the right-side Session
        // panel. order 5 places it right after the built-in Environment section
        // until the reader drags it elsewhere.
        ctx.slots.inject('conversation.session.panel.section', () =>
          ctx.slots.register(
            {
              name: 'conversation.session.panel.section',
              id: 'dsh-api-monitor',
              order: 5,
              label: () => translate('title'),
            },
            (props) => h(Panel, { ...props, t: translate }),
          ),
        )

        ctx.slots.inject('conversation.session.header.utilities', () =>
          ctx.slots.register(
            {
              name: 'conversation.session.header.utilities',
              id: 'dsh-api-monitor',
              order: 60,
            },
            (props) => h(Pill, { ...props, t: translate }),
          ),
        )

        // Frame-wide floating seat: keeps the balance panel readable on pages
        // that do not render the Session panel (Context Insights, Plugins, …).
        ctx.slots.inject('shell.overlay', () =>
          ctx.slots.register(
            {
              name: 'shell.overlay',
              id: 'dsh-api-monitor-float',
              order: 50,
            },
            (props) => h(FloatingDetail, { ...props, t: translate }),
          ),
        )
      },
    }
  },
})
