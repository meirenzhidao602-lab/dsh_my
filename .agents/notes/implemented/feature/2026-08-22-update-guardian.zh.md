# Agent Note: 人工确认的源码更新守护插件

Status: implemented

[English](2026-08-22-update-guardian.md) | 中文

## 问题

DSH 检出可以带有本地提交，而官方远程分支与 profile 中安装的插件仍各自继续发布。`git pull` 只有在改变当前工作树时才发现文本冲突；插件市场更新则可能接受一个 DSH peer 范围不包含当前检出的版本。两条路径都不能在改动前形成一份可审核决定，同时固定本地提交、官方提交、已安装 profile、验证证据与恢复点。

## 决定

`@deepseek-ai/dsh-update-guardian` 是一个可选双端插件，而不是 agent 指令。Host 端拥有更新事务和仅限回环访问的 HTTP 控制器；浏览器端贡献一个 `settings.plugins.tab` 页面。页面首先用直白语言给出结论，确认当前目录是否被修改，并只显示下一个有效操作。页面用数量概括检测到的本地改动、重叠修改和插件兼容问题；准确提交、路径、依赖范围和验证输出默认收起为技术详情。skill 以后可以解释少见故障，但模型不参与安全决定；即使没有模型或 API key，该流程仍可使用。

每次审核都会拉取配置的远程分支，记录准确的本地与官方 SHA，统计分歧，读取未提交路径，并调用不会修改工作树的 `git merge-tree --write-tree --messages`。stage 1 冲突记录会转成去重路径列表。审核还会读取 `pnpm list --depth Infinity` 报告的每个已安装 profile 包；如果某包的有效 `@deepseek-ai/dsh-*` peer 范围不接受候选根版本，该包会阻断候选。未提交路径、合并冲突和 peer 排除都会产生 `blocked`；插件不会自行选择解决方式。

无冲突审核只会产生 `review-required`，并不等于批准。验证会创建私有临时根目录，并从已记录的本地 SHA 建立 detached 候选 worktree，用 `--no-commit` 合并已记录的官方 SHA，再通过 `ctx.subprocess` 运行配置的字面 argv 命令。默认 bundle 使用 frozen install 和构建。每条命令的输出、超时和进程树终止限制均可配置。teardown 会中止唯一的活动事务，等待子进程静止，注销 worktree，并只移除自己拥有的临时根目录。

验证成功后会生成一个绑定该提交对的不透明内存 plan id。应用操作必须携带该 id，并重新核对 HEAD、远程跟踪 ref 与干净工作树；任何变化都会使计划失效。插件在合并准确的官方 SHA 之前，先从旧 HEAD 创建带时间戳的恢复分支。意外合并失败会执行 abort；不会 hard reset，也不会自动解决冲突。合并成功后会报告恢复分支和 `restartRequired`；插件绝不会替换或重启承载自己的 DSH 进程。

无论主 Web 服务器如何绑定，控制器只接受来自回环 socket 的同源请求。修改路由要求 JSON，并执行可配置的请求体上限。因此即使 Web 的其他部分可从网络访问，LAN 浏览器和跨源页面也拿不到仓库写权限。

## 组合

`@deepseek-ai/dsh-update-guardian` 同时提供 `dsh.bundle` 元数据和双端运行时，并遵守准确的客户端产物 allowlist。该包不会插入 `dsh-web-app`。安装它会加入唯一的双端 row，并配置 Web profile 路径。浏览器模块注册表从 profile 包根目录解析客户端声明，因此必须直接安装这一个包；如果把运行时藏在 bundle 的依赖后面，Host 端可能已加载而浏览器端仍缺失。保持可选可以避免仅仅安装普通 Web bundle 就出现源码修改入口。

## 证据

包测试覆盖 merge-tree 冲突提取、阻断验证、隔离验证、准确 SHA 应用、恢复分支创建、过期计划拒绝、结论优先的浏览器文案、默认收起的技术证据、操作门控、全部阻断类别、本地化 slot 注册、同源路由绑定和 invariant companion。包级 typecheck 与 Host/client 双端 bundle 构建覆盖两个编译面和客户端纯度规则。产品可见设置流程使用真实的可选 Web 组合验证。

## 限制

Git 能干净合并且配置命令成功，不能证明行为兼容性；部署通过 `validationCommands` 自行加入额外测试和启动 smoke。Profile 检查只评估已安装 manifest。尚未安装的市场版本必须先在独立位置暂存，才能审核其 peer 声明。应用已验证合并会更新源码，但重启和任何基于恢复分支的 reset 都刻意交由人处理。

## Alternatives considered

**以 agent skill 作为主机制。** skill 无法可靠串行化并发点击、拥有子进程 teardown、强制回环 HTTP 访问，也不能在无模型时使用。它只适合可选地审阅插件已经产生的证据。

**先合并远程分支，再检查冲突。** 这会在审核门之前改变活动工作树，并把中断的决定留在普通仓库状态中。

**自动解决干净合并并重启。** 文本干净弱于依赖和运行时兼容；插件替换自己已加载的代码还会增加第二个故障窗口。显式计划和重启边界让两个决定都保持可见且可恢复。

## Consequences

更新决定现在具有一套可审核状态机、准确提交身份、隔离构建证据、profile peer 诊断，并会在修改源码前创建恢复分支。代价是显式的两步审核与重启、临时 worktree 磁盘占用，以及由部署自行维护验证命令；插件刻意不承诺语义兼容，也不会批准一个尚未取得的市场版本。
