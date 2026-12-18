# dsh-api-monitor

[English](README.md) | **简体中文**

一个面向 [DeepSeek Harness](https://github.com/deepseek-ai)（DSH）的插件包：把当前模型所用 API 的余额常驻在会话头部，不必等到聊到一半才发现账户余额不足。

![右侧会话面板里的余额面板](docs/screenshot-panel.png)

会话头部会多出一个小胶囊，只显示一个数字：

- 钱包类服务商显示 `¥12.34` / `$99.24`；
- 额度窗口类服务商显示 `5h 已用 3%` —— 百分比表示**已用**，不是剩余；
- 当前模型对应的账户无法读取、退回到你持有的另一个账户时显示 `↪ ¥12.34`；
- 读不到任何数字时显示 `—`，悬停提示里写明原因。

## 面板操作

胶囊和会话面板自己的开关（胶囊左边的列表图标）是同一个右侧面板上的两个独立开关。

| 当前看到 | 点胶囊 | 点面板开关 |
| --- | --- | --- |
| 面板关闭 | 只显示余额（余额独享） | 只显示上下文 |
| 余额独享 | 收回面板；收起期间上下文不会闪现 | 上下文加入：完整会话面板（环境、余额、上下文……） |
| 余额 + 上下文 | 只隐藏余额，上下文保留 | 只收起上下文，余额面板保留 |
| 仅上下文 | 余额加入 | 关闭面板 |

余额独享时「上下文」标题仍然保留，点一下就能把上下文内容展开到余额分栏旁边。再点一次胶囊会隐藏余额分栏（如果面板就是这个胶囊单独打开的，则一起收回）。之前被手动折叠过的上下文，经面板开关重新带回时会自动展开。这个分栏本身也在面板的可折叠列表中，可以像其他分栏一样折叠、拖动和排序：

- **余额** —— 每个币种的总额以及充值/赠送拆分；额度窗口类服务商每个窗口一条进度条，显示已用百分比和带日期的重置时间。
- **消耗** —— 今日、最近一小时和近 7 天的消耗，附 24 小时曲线及其采样跨度。
- **Token** —— 本会话的未缓存输入、输出及缓存命中占比，加上今日全设备总量。

窗口没有停靠空间时（窗口较窄、右侧打开了侧边栏），会话面板以浮层显示；点击面板外面（包括胶囊）会先把它收起，所以在浮层状态下再点一次胶囊就是关掉面板。

会话面板**右上角的 ×** 会把余额分栏和「上下文」分栏一起关掉——整个会话面板收起；余额独享和两边都显示时都能用。全局页面的浮动卡片仍用自己的「收起」按钮。

两张按小时的柱状图（近 24 小时消耗、「滚动 5h」近 24 小时已用%）在每小时后面垫一根灰色峰值底柱，前面是单色数值柱；鼠标悬停可以看到该小时的用量，被悬停的那一根外面会出现一圈圆角虚线框，没有采样的小时显示「暂无数据」。消耗图的数值柱在图表出现时会从底部升起并淡入一次。

余额面板打开时，如果从左侧切到「上下文洞察」这类全局页面，或切到没有会话面板座位的视图（轨迹、编队……），余额面板会变成右侧的浮动卡片继续显示，而不是被关掉。全局页面会让出右侧空间，卡片标题上的「收起」可以随时关闭它；回到「对话」后它回到会话面板里原来的位置。用左侧导航离开会话再回到原来的会话时，只要余额面板原本就开着，它仍然开着。

`刷新` 会立即重新读取服务商；否则 Host 每分钟轮询一次。当有多个账户可读时，标题下方的一排 tab 用于切换，第一个 tab 恢复为跟随当前模型。

## 数据怎么来的

账户跟随**你当前会话正在使用模型对应的服务商**，从该会话的请求上下文读取；只有该会话的服务商没有对应路由时，才使用部署默认值。切换模型就会切换所监视的账户。

| 服务商 | 接口 | 形态 |
| --- | --- | --- |
| `opencodego`（OpenCode Zen Go） | `GET https://opencode.ai/zen/go/v1/usage` | 额度窗口 |
| `deepseek` / `deepseek-official` | `GET https://api.deepseek.com/user/balance` | 钱包 |
| `deepseek-account` | 已登录的 DSH 账号服务 | 钱包 |
| 声明为 `shape: openai-billing` 的中转站 | `{url}/dashboard/billing/subscription` 和 `/usage` | 钱包（总额减已用） |
| 你在 `providers` 下声明的任何服务商 | 你填的 `url` | 钱包或额度窗口 |

密钥在每次轮询时通过 DSH 凭据服务解析，永远不会到达浏览器。Client 端只访问一个同源的 Host 路由，所以不需要 CORS 设置、代理或页面里的 token。读取失败一定显示原因，绝不显示为 0 余额。

## 安装

要求 DSH `^0.3.0-rc.2`（`engines.dsh`）。

```text
插件 → 添加插件
```

然后填以下任意一种：

- `https://github.com/fjmxby/dsh-api-monitor` —— 本仓库；
- 本地 checkout 的绝对路径。

包尚未发布到 npm。manifest 名是 `dsh-api-monitor`，与仓库名、客户端模块 id、插件行名一致，因此通过 GitHub 地址或本地目录安装时都使用这个名字。

同样的安装 spec 也适用于 `plugin_manager` 工具的 `install_bundle` 动作。插件行显示为 **API 余额与用量** / **API balance and usage**，安装后默认启用。

DSH 0.3 以包名作为 client module graph 的键：`package.json` 的 `name`、`client.js` 里的浏览器模块 id，以及插件行的 `name` 必须一致。本仓库在这些地方都是 `dsh-api-monitor`。如果你 fork 后改名，需要一起改。

## 配置

插件所需的全部配置都在插件行的 `config` 中：

```yaml
- id: dsh-api-monitor
  name: 'dsh-api-monitor'
  config:
    refreshSeconds: 60   # 轮询间隔秒数，最小 15
    provider: auto       # 或 'deepseek-official'、'deepseek-account'、'opencodego'、自定义 id
    providers:           # 额外声明的服务商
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

`parse` 路径用点号分隔，缺省会回退到 DeepSeek 的字段名；所以已经返回 `balance_infos` 的接口只需要 `url` 和 `keyRef`。`shape: windows` 读取按窗口返回百分比的响应，其 `parse` 字段为 `windows`、`key`、`label`、`percent`、`resetsAt`。

`shape: openai-billing` 读取 one-api / new-api 中转站回答的 OpenAI 旧账单接口——`{url}/dashboard/billing/subscription` 返回美元总额，`{url}/dashboard/billing/usage` 返回以分为单位的已用金额——并显示差额。这些中转站会忽略 usage 接口的日期范围，所以这个数字是生命周期累计消耗；如果某个中转站不一样，可用 `totalField`、`usageField`、`usageInCents: false` 和 `currency` 覆盖默认假设。

```yaml
      my-relay:
        label: My relay
        shape: openai-billing
        url: https://relay.example.com/v1
        keyRef: MY_RELAY_API_KEY
```

`keyRef` 是 DSH 凭据库（`$DSH_HOME/.credentials.yaml` 的 `refs:`）里的条目名，不是密钥本身。

## 已知限制

- **消耗来自余额采样，不是用量接口。** 多数服务商不提供用量 API，所以插件在每次轮询时记录余额并把下降量累加。充值不会被误当作负消耗，但单次轮询间隔内的消耗无法再细分，历史也从第一次轮询开始。历史保留 14 天；曲线至少需要两个采样点。
- **今日 token 总量是尽力而为。** 活跃会话由内存日志汇总；今天创建但已不活跃的会话通过 session query 读取，预算 2.5 秒；预算耗尽时面板会提示。
- **一行同一时间只观察一个账户。** 用 tab 行切换；在行配置里设置 `provider:` 可在启动时固定另一个账户。
- 两个共享同一个 `$DSH_HOME` 的 DSH 实例会写同一份采样账本，后写者覆盖前者；另一个实例采集的样本可能丢失。

## 开发

无需依赖、无需构建。测试用纯 Node 运行，覆盖服务商解析、凭据处理、账本消耗算法，以及用最小 React shim 运行真实浏览器端代码：

```sh
npm test
# 或单独运行
node test/smoke.mjs
node test/client-render.mjs test/sample-windows.json
node test/client-render.mjs test/sample-money.json
```

`node test/host-live.mjs auto` 会用本机凭据对真实端点跑完整 Host 流程——可选，只打印 payload，不打印密钥。详见 [test/README.zh-CN.md](test/README.zh-CN.md)。

## 发布到 GitHub

插件已发布在 **https://github.com/fjmxby/dsh-api-monitor**（本仓库的 `main` 跟踪 `origin/main`，发布版本打了 `v1.1.17` 标签）。如果你想发布自己的副本或 fork：

1. 在 GitHub 上新建一个**空的**仓库，名字用 `dsh-api-monitor`（不要勾 README、`.gitignore`、License，避免第一次推送冲突）。
2. 添加 remote 并推送：

   ```sh
   git remote add origin https://github.com/<你的账号>/dsh-api-monitor.git
   git push -u origin main
   ```

   不想用命令行可以用 GitHub Desktop：*Add* → *Add Existing Repository* 选中本文件夹，再点 *Publish repository*（想要公开就别勾 “Keep this code private”）。
3. 可选，打一个版本标签：

   ```sh
   git tag v1.1.17
   git push origin v1.1.17
   ```

每次推送 `main`（以及 PR）时，[`.github/workflows/test.yml`](.github/workflows/test.yml) 里的 GitHub Actions 会用 Node 22 跑 `npm test`。仓库公开后，插件可以直接从仓库安装：**插件 → 添加插件**，粘贴仓库地址即可。

本包**没有**发布到 npm；只有以后决定发 npm 时才需要登录并 `npm publish`（先升版本号，在本目录执行）。不要把凭据提交上去：`node_modules`、`test/live-payload.json` 和日志文件都已在 `.gitignore` 中。

## 详细说明

[docs/DETAIL.zh-CN.md](docs/DETAIL.zh-CN.md) 更详细地介绍面板、服务商解析、限制以及全部配置项。英文版见 [docs/DETAIL.md](docs/DETAIL.md)。版本变化见 [CHANGELOG.zh-CN.md](CHANGELOG.zh-CN.md)，测试覆盖范围见 [test/README.zh-CN.md](test/README.zh-CN.md)。

## License

[MIT](LICENSE)
