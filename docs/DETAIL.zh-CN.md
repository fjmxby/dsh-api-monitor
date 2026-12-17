# API 余额与用量

[English](DETAIL.md) | **简体中文**

不用离开对话，就能看到当前模型背后 API 的余额。

## 看到的内容

会话头部会多出一个小胶囊，带一个状态圆点和一个数字：

- 钱包类服务商显示 `¥12.34`；
- 额度窗口类服务商显示 `5h 已用 3%` / `5h Used 3%` —— 百分比表示**已用**，不是剩余；
- 当前模型的服务商没有余额接口、退回你持有的另一个账户时显示 `↪ ¥12.34`；
- 无法读取时显示 `—`，悬停提示中写明原因。

点胶囊会单独打开余额分栏：右侧会话面板只显示这一栏的内容，「上下文」的标题仍然保留，点一下即可把它也加进来。面板自己的开关只会打开上下文等分栏，不会带出余额分栏；两边互相独立，只有两边都点开才会一起出现在同一个面板里。在单独视图里点面板自己的开关（胶囊左边的列表图标），会把上下文等分栏一起展开、回到完整面板，而不是把面板收起。两边都显示时再点这个开关，只会把上下文面板收起、回到余额独享，而不是关闭整个面板；此时余额分栏还在，再点开关又能把上下文唤回来。单独视图下点击「上下文」标题，上下文就会在余额分栏旁展开；此时再点胶囊只隐藏余额分栏。如果面板就是胶囊单独打开的，再点一次会收回面板，并在收起动画期间继续隐藏上下文，不会闪现。这个分栏本身也可以像其他分栏一样折叠、拖动和排序：

- **余额 / 额度使用** —— 每个币种的总额以及充值/赠送拆分。额度窗口类服务商每个窗口（5h / 周 / 月）一条进度条，显示已用百分比和带日期的重置时间（`今天 03:18`、`周一 08:00`、`12-19 19:12`）。
- **消耗** —— 今日、最近一小时和近 7 天的消耗，附 24 小时曲线及其采样跨度。
- **Token** —— 本会话的未缓存输入、输出及缓存命中占比，加上今日全设备总量（输入、输出、缓存 token）。

`conversation.session.panel.section` 只存在于「对话」视图，全局页面（例如左侧的「上下文洞察」）和「轨迹」等其他会话视图根本不渲染它。为了解决这一点，插件还在框架级插槽 `shell.overlay` 里挂了一个浮动副本：只要余额面板开关是打开的，而会话面板里的分栏不在屏幕上，就在右侧显示一张浮动卡片，而不是把开关关掉。全局页面会通过 `html[data-dsh-api-monitor-dock]` 让出右侧 384px；卡片标题栏的「收起」会关闭它（同时关掉余额开关）。回到「对话」时，如果会话面板开着，余额分栏自动回到面板里原来的位置；如果面板原本是关的，而浮动面板是刚刚用胶囊在无面板座位上打开的，回到对话会自动以「余额独享」打开会话面板。在「轨迹」等视图中，胶囊直接切换这张浮动卡片。

`刷新` 会立即重新读取服务商；否则 Host 每分钟轮询一次。当有多个账户可读时，标题下方的一排 tab 用于切换，第一个 tab 恢复为跟随当前模型服务商。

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

返回 [README 中文版](../README.zh-CN.md) · [English README](../README.md) · [MIT License](../LICENSE)
