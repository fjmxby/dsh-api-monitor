# API 余额与用量

[English](DETAIL.md) | **简体中文**

不用离开对话，就能看到当前模型背后 API 的余额。

## 看到的内容

会话头部会多出一个小胶囊，带一个状态圆点和一个数字：

- 钱包类服务商显示 `¥12.34`；
- 额度窗口类服务商显示 `5h 已用 3%` / `5h Used 3%` —— 百分比表示**已用**，不是剩余；
- 当前模型的服务商没有余额接口、退回你持有的另一个账户时显示 `↪ ¥12.34`；
- 无法读取时显示 `—`，悬停提示中写明原因。

余额分栏位于右侧**会话面板**里，和内置的「环境」分栏、dsh-context 的「上下文」分栏并列。同一个面板上有两个互不影响的开关：胶囊，和面板自己的开关（胶囊左边的列表图标）。

| 当前看到 | 点胶囊 | 点面板开关 |
| --- | --- | --- |
| 面板关闭 | 只显示余额（余额独享） | 只显示上下文 |
| 余额独享 | 收回面板；收起动画期间继续隐藏上下文，不会闪现 | 上下文加入：完整会话面板（环境、余额、上下文……） |
| 余额 + 上下文 | 只隐藏余额，上下文保留 | 只收起上下文，余额面板保留 |
| 仅上下文 | 余额加入 | 关闭面板 |

- **余额独享** —— 只显示余额分栏和「上下文」标题。点「上下文」标题即可把它展开到余额分栏旁（折叠过的上下文会展开），其他分栏也一起回来。
- 余额开关开着时，面板开关切换的是上下文（独享 ↔ 并排）；余额开关关着时，它照旧开/关只有上下文的面板。
- 被手动折叠过的「上下文」分栏，经面板开关重新带回时会自动展开。
- 其他方式关闭面板（Escape 关掉浮层、切换会话）同样会重置余额开关；胶囊和面板开关快速混合连点也会保持状态同步。
- 面板以浮层显示时（没有停靠空间，例如右侧打开了侧边栏），点击面板外面（包括胶囊）会先把它收起；因此此时再点一次胶囊就是关闭面板，而不是重新打开。
- 会话面板**右上角的 ×** 会把余额分栏和 dsh-context 的「上下文」分栏一起关掉——整个会话面板收起；余额独享和两边都显示时都可用。停靠状态下面板通过自己的开关收起；浮层状态下面板已在外部按下时自行收起，× 只把开关归零。全局页面的浮动卡片仍用自己的「收起」按钮。
- × 距内容右缘多缩进 40px，避免固定在视口右上角的页面悬浮工具（如翻译扩展的按钮）盖住它、把点击吞掉。

余额分栏本身也可以像其他分栏一样折叠、拖动和排序：

- **余额 / 额度使用** —— 每个币种的总额以及充值/赠送拆分。额度窗口类服务商每个窗口（5h / 周 / 月）一条进度条，显示已用百分比和带日期的重置时间（`今天 03:18`、`周一 08:00`、`12-19 19:12`）。
- **消耗** —— 今日、最近一小时和近 7 天的消耗，附 24 小时曲线及其采样跨度。
- **Token** —— 本会话的未缓存输入、输出及缓存命中占比，加上今日全设备总量（输入、输出、缓存 token）。

两张按小时画的柱状图——「消耗」的近 24 小时消耗、「滚动 5h」的近 24 小时已用%——采用峰值背景的柱状图：每个小时先画一根占满图表高度的灰色圆角底柱，底柱顶端就是这一序列的峰值（图注会写出峰值），前面的单色柱是这一小时的实际数值。鼠标移到柱子上会弹出该小时的用量（例如 `12-17 11:00 · 已用 10%`、`12-17 11:00 · 消耗 ¥0.40`）；被悬停的那一列外面会出现一圈占满高度的圆角虚线框（和 dsh-context 柱状图相同的提示，160ms 淡入）；没有采样的小时显示「暂无数据」。消耗图的数值柱会在图表出现时从底部升起并淡入一次，按从左到右错开（`dsh-api-monitor-bar-in`）；已用% 图的柱子不动，两者在系统「减少动态效果」下都会关闭。

`conversation.session.panel.section` 只存在于「对话」视图，全局页面（例如左侧的「上下文洞察」）和「轨迹」等其他会话视图根本不渲染它。为了解决这一点，插件还在框架级插槽 `shell.overlay` 里挂了一个浮动副本：只要余额面板开关是打开的，而会话面板里的分栏不在屏幕上，就在右侧显示一张浮动卡片，而不是把开关关掉。全局页面会通过 `html[data-dsh-api-monitor-dock]` 让出右侧 384px；卡片标题栏的「收起」会关闭它（同时关掉余额开关）。回到「对话」时，如果会话面板开着，余额分栏自动回到面板里原来的位置；如果面板原本是关的，而浮动面板是刚刚用胶囊在无面板座位上打开的，回到对话会自动以「余额独享」打开会话面板。在「轨迹」等视图中，胶囊直接切换这张浮动卡片。

`刷新` 会立即重新读取服务商；否则 Host 每分钟轮询一次。当有多个账户可读时，标题下方的一排 tab 用于切换，第一个 tab 恢复为跟随当前模型服务商。

## 面板挂在哪些插槽

浏览器端注册了这些 DSH 客户端座位：

| 座位 | 画什么 |
| --- | --- |
| `conversation.session.header.utilities`（id `dsh-api-monitor`，order 60） | 会话头部的胶囊 |
| `conversation.session.panel.section`（id `dsh-api-monitor`，order 5） | 会话面板里的余额分栏 |
| `shell.overlay`（id `dsh-api-monitor-float`，order 50） | 会话面板不在屏幕上时顶替的浮动卡片 |
| `sidebar.right.pane.tab` + `sidebarRightTabs`（旧版兼容） | 旧右侧边栏标签的正文，保证已保存的布局仍能恢复 |

`conversation.session.panel.section` 只在「对话」视图里渲染；全局页面（上下文洞察、插件……）和没有面板座位的会话视图（轨迹……）改由 `shell.overlay` 里的浮动副本顶上。

浏览器端只有单个 `client.js`，没有构建步骤。它在 `<html>` 上标记 `data-dsh-api-monitor-open`（余额开关打开）、`data-dsh-api-monitor-focus`（独享视图——只留下余额分栏和 dsh-context 的标题）和 `data-dsh-api-monitor-dock`（浮动副本正在显示；全局页面以此在右侧留出 384px）。注入的样式表只做隐藏，其他分栏自己的展开/折叠状态保持用户设置的样子（只有面板开关把上下文带回时，才会把折叠过的上下文重新展开）。

## 数据怎么来的

| 服务商 | 接口 | 形态 |
| --- | --- | --- |
| `opencodego`（OpenCode Zen Go） | `GET https://opencode.ai/zen/go/v1/usage` | 额度窗口 |
| `deepseek` / `deepseek-official` | `GET https://api.deepseek.com/user/balance` | 钱包 |
| `deepseek-account` | 已登录的 DSH 账号服务 | 钱包 |
| 声明为 `shape: openai-billing` 的中转站 | `{url}/dashboard/billing/subscription` 和 `/usage` | 钱包（总额减已用） |
| 你在 `providers` 下声明的任何服务商 | 你填的 `url` | 钱包或额度窗口 |

服务商根据你当前会话正在回答的模型来选择——胶囊会向 Host 查询该会话解析到哪个服务商，因此切换模型就会切换所监视的账户。只有该会话自己的服务商没有路由时，部署默认值才起作用。完全匹配不到时，这一行会退回到一个凭据确实存在的账户，并用 `↪` 标记胶囊。

密钥在每次轮询时通过凭据服务解析，永远不会到达浏览器。Client 端只访问一个同源的 Host 路由，所以不涉及 CORS 设置、代理或页面里的 token。读取失败一定显示原因——绝不显示为 0 余额。

## 已知限制

- **消耗来自余额采样，不是用量接口。** 多数服务商不提供用量 API，所以插件在每次轮询时记录余额并把下降量累加。充值不会被误当作负消耗，但单次轮询间隔内的消耗无法再细分，历史也从第一次轮询开始——新安装的插件要过几分钟才会有曲线，不是一整年的数据。面板会说明已采样多久。历史保留 14 天。
- **曲线至少需要两个采样点**，额度趋势需要三个；在此之前，面板会提示历史仍在积累，而不是画出一根误导性的柱子。
- **今日 token 总量是尽力而为。** 活跃会话由内存日志汇总；今天创建但已不活跃的会话通过 session query 读取，预算 2.5 秒；预算耗尽时面板会提示。今天之前创建的会话不会按天拆分。
- **一行同一时间只观察一个账户。** 用 tab 行切换；在行配置里设置 `provider:` 固定服务商，会在启动时覆盖“跟随模型”的默认行为。

## 配置

插件所需的全部配置都在插件行的 `config` 中：

```yaml
- id: dsh-api-monitor
  # 必须与安装后的包名以及 client.js 中的客户端模块 id 相同。
  name: 'dsh-api-monitor'
  config:
    refreshSeconds: 60      # 轮询间隔秒数，最小 15
    provider: auto          # 或 'deepseek-official'、'deepseek-account'、'opencodego'、自定义 id
    providers:              # 额外声明的服务商
      my-relay:
        label: My relay
        shape: money
        url: https://relay.example.com/v1/balance
        keyRef: MY_RELAY_API_KEY
        parse:
          wallets: data.wallets
          total: total
          granted: granted
          toppedUp: topped_up
          currency: currency
```

`parse` 路径用点号分隔，缺省会回退到 DeepSeek 的字段名；所以已经返回 `balance_infos` 的接口只需要 `url` 和 `keyRef`。`shape: windows` 读取按窗口返回百分比的响应，其 `parse` 字段为 `windows`、`key`、`label`、`percent` 和 `resetsAt`。

`shape: openai-billing` 读取 one-api / new-api 中转站回答的 OpenAI 旧账单接口——`{url}/dashboard/billing/subscription` 返回美元总额，`{url}/dashboard/billing/usage` 返回以分为单位的已用金额——并显示差额。这些中转站会忽略 usage 接口的日期范围，所以这个数字是生命周期累计消耗；如果某个中转站不一样，可用 `totalField`、`usageField`、`usageInCents: false` 和 `currency` 覆盖默认假设。

```yaml
      my-relay:
        label: My relay
        shape: openai-billing
        url: https://relay.example.com/v1
        keyRef: MY_RELAY_API_KEY
```

`keyRef` 是 DSH 凭据库（`$DSH_HOME/.credentials.yaml` 的 `refs:`）里的条目名，不是密钥本身。

返回 [README 中文版](../README.zh-CN.md) · [English README](../README.md) · [更新记录](../CHANGELOG.zh-CN.md) · [MIT License](../LICENSE)
