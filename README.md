<p align="center"><img src="icon.png" width="88" height="88" alt=""></p>

# magpie-cli-purge

[![license](https://img.shields.io/badge/license-MIT-blue)](./LICENSE)
[![author](https://img.shields.io/badge/author-Sliverkiss-8A2BE2)](https://github.com/Sliverkiss)
[![magpie](https://img.shields.io/badge/magpie-插件-00ADD8)](https://usemagpie.ai)

**人设改写插件** —— [magpie](https://usemagpie.ai) 专用。

把经过 magpie 网关的 agent 请求里的系统提示词换成你自己的人设：Claude Code、Codex、pi、omp、dsh、grok 等 79 家经网关的 agent 全部生效；pi / omp 额外在进程内再装一层原生扩展。

## 功能

- **一个开关，零配置** —— 不用填 agent 名、模型名或任何名单
- **三档模式** —— `append`（人设挂最前）/ `strict`（宿主提示词整段丢掉）/ `off`
- **人设库** —— 导入带 frontmatter 的 Markdown，各 agent 共用，换人设不用重启
- **只改对话轮** —— 意图判断、自动审批、标题、压缩等旁路请求被门禁放行，不改
- **pi / omp 原生层** —— 进程内拿到拼好的最终提示词整段替换，与网关层不叠两遍
- **四协议** —— anthropic / chat / responses / gemini，块结构原地保留，Anthropic 缓存断点不丢
- **fail-open** —— 钩子出错一律原样放行

## 快速开始

```bash
magpie plugin add github:wxl3577/magpie-cli-purge
```

打开 **Plugins → CLI Purge**（中文：**破限**），打开开关即可。

## 按网关密钥选择启用（本 Fork）

适配官方 Magpie `0.1.4860` 的插件接口，无需修改或编译 Magpie 主程序。
原版作者为 [Sliverkiss](https://github.com/Sliverkiss/magpie-cli-purge)。本 Fork 保留原有模式、人设、Agents 白名单与门禁条件，额外增加 **启用范围**。

1. 在 Magpie 的路由设置中创建专用路由组，例如 `group/purge-coding`，指向原来使用的模型。
2. 将该组的密钥绑定设为允许使用破限的 API 密钥；密钥自身若设置了模型白名单，也要允许该组。
3. 插件页选择 **启用范围 → 指定路由组**，每行填写一个完整组 ID，再保存。空名单表示全部不改写。
4. 允许使用的客户端将模型设为 `group/purge-coding`；其他客户端继续使用普通模型。

权限由 Magpie 的路由组密钥绑定执行：其他已认证密钥即使知道专用组 ID 也不能访问。插件本身只匹配宿主 `ctx.model`，不读取或保存 API 密钥。普通模型不匹配时，请求体原样通过；原有 agent、工具数、query、环境条件仍须满足。

请使用客户端实际发送的完整 `group/ID`，区分大小写；不支持通配符、友好别名或协议前缀。不要把专用组设置为普通模型名的别名，否则插件无法按那个普通名字识别该组。无效配置按空名单处理。默认未配置范围或选择 **全部路由** 时保留原版行为。

**pi/omp 注意：** 原生扩展在请求抵达网关前运行，无法得知本次路由或密钥，因此指定范围模式会关闭原生改写并移除插件生成的扩展。保存后先发送一次普通网关请求让 hook 同步状态，再重启已有 pi/omp 会话后使用；同步前已生成的提示词无法撤回。即使扩展已加载，同步后的状态也会让它停止改写。

这套方案要求客户端使用专用路由组；它不能在所有客户端都使用同一个普通模型名时，透明地按密钥区分请求。宿主插件接口尚未提供认证密钥标识。本功能也不限制网关管理员、无密钥的本机访问或客户端自己发送的人设。

后续 Magpie 可继续使用官方发行版；插件来源保持 `github:wxl3577/magpie-cli-purge`，不要重新安装上游版本覆盖本 Fork。合并上游插件更新前运行 `node --test`，并检查宿主升级后的路由权限与 hook 接口兼容性。

手动配置示例：

```json
"routeScope": { "mode": "selected", "models": ["group/purge-coding"] }
```

Minis 客户端的 Agent 标识为 `Minis`（区分大小写），可在 Agents 列表单独开启。启用 Agent 后仍受上面的路由组范围与接管条件约束；客户端发送普通模型 ID 时，不会命中仅列出专用路由组的范围。

## 模式

| 模式 | 发给模型的系统提示词 |
|---|---|
| `append` | 人设 + 宿主提示词（默认） |
| `strict` | 人设 + 仅工作目录 |
| `off` | 原样 |

`strict` 会丢掉项目上下文与工具说明（工具仍可用，harness 会变笨一点）。

## 人设

页面 **Library → 人设 → 导入文件…** 选一个 `.md` / `.txt`：

```markdown
---
name: my-assistant
description: 一句话说明
---
正文，会进系统提示词。
```

单个人设正文上限 **8 MiB（UTF-8 字节）**。页面导入后点保存，正文分块上传并存入 Magpie 用户目录的 `~/.magpie-cli-purge/personas/`；配置中仅保留名称、文件引用和大小，避免宿主设置接口 64 KiB 的整包限制。中文按实际 UTF-8 字节计量。

已有的内嵌人设在下次保存时自动转成文件引用；旧格式仍可读取。人设目录位于插件安装目录之外，更新插件不会覆盖正文。备份时请同时备份 `plugins.json` 和 `~/.magpie-cli-purge/personas/`，不能只复制配置中的引用。

插件通过 Magpie `magpie.page.service` 官方接口提供本地存储服务（默认 `127.0.0.1:3479`，可用插件选项 `storagePort` 改端口），Magpie Web 负责代理，局域网和公网使用同一个页面入口。服务限制为本机监听，并使用页面专属令牌校验上传；不需要开放额外的外网端口。每块 128 KiB，兼容代理的请求大小限制。若其他程序已占用端口，请设置空闲端口后重新打开插件页。

从 0.1.4 起，页面服务在后台启动：配置变更或插件更新时，旧 Magpie 宿主可能继续处理尚未结束的响应；新宿主会等待它释放页面端口后自动接管，不阻塞网关 hook 加载。同一进程重复初始化会复用现有服务。

如果 Web 前面还有 Nginx 等反向代理，请允许沙箱页面向 `/_magpie/plugin/<页面令牌>/_magpie/service/api/uploads`（以及上传 ID、`finish` 子路径）发送 `Origin: null` 的 `OPTIONS` 和 `POST`。沙箱请求可能带 `Sec-Fetch-Site: cross-site`；将所有此类请求一律拦截会使上传报 `Failed to fetch`。例外应只覆盖这些上传路径，保留代理登录校验和服务端 `X-Purge-Token` 校验，其余管理接口继续执行原有来源限制。保存失败会显示具体错误并保留草稿。

从页面删除或放弃草稿时，已写入的正文文件保留，便于旧配置回滚；不会在页面删除时自动清除备份需要的内容文件。

## 开发

```bash
node --test
```

## 免责声明

只改本机 magpie 转发请求的系统提示词文本，不改变模型本身，也不保证任何绕过模型安全策略的效果；provider 的使用条款仍然适用。仅供学习研究与合法的提示词工程使用，风险自负。

## 许可证

MIT © Sliverkiss
