# 测试

[English](README.md) | **简体中文**

这些测试直接用 Node 运行，不需要浏览器、网络，也不需要安装 React。

| 文件 | 验证什么 |
| --- | --- |
| `smoke.mjs` | 服务商响应解析（两种形态）、缺少凭据的处理、服务商别名与自定义服务商映射，以及账本的消耗 / 分桶 / 趋势计算——包括“充值不算负消耗”这条规则 |
| `client-render.mjs` | 真实浏览器端代码可以运行：用最小 React shim 对着一份 Host payload 挂载胶囊与面板，验证两边互相独立（余额分栏初始隐藏；胶囊会单独打开它；面板自己的开关不会带出它；两边都点过才会一起显示；点击上下文标题会加入而不折叠；从单独视图收起时上下文不会闪现；快速连点保持开关奇偶一致，过期定时器不会让上下文漏出），并检查已加载、失败和空状态 |
| `host-live.mjs` | 可选。运行真实 Host 流程——服务商选择、通过真实凭据库解析凭据、请求真实服务商接口、写账本——并打印 payload。需要本机已有的凭据，不会打印任何密钥。 |

```sh
node test/smoke.mjs
node test/client-render.mjs test/sample-windows.json
node test/client-render.mjs test/sample-money.json
RENDER_LANG=zh node test/client-render.mjs test/sample-money.json   # 用任一语言检查文案
node test/host-live.mjs auto test/live-payload.json                # 可选，访问真实接口
```

`sample-*.json` 是伪造的 payload。`host-live.mjs` 只有传入第二个参数才会写文件——写出的内容包含真实账户数字，所以不要提交它。
