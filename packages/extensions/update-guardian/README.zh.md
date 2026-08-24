# @deepseek-ai/dsh-update-guardian

[English](README.md) | 中文

用于 Web profile 的可选 DSH 源码更新守护插件。一个双端插件同时提供仅限本机回环访问的 Host 控制器，并向“插件”设置贡献**更新审核**标签页。标签页首先用直白语言给出能否更新的结论，说明当前目录是否被修改，并只显示下一个可执行操作；提交 id、路径、依赖范围和命令输出保留在默认收起的技术详情中。控制器拉取配置的远程分支，比较固定的本地与官方提交，在不改动工作树的情况下列出未提交文件和 Git 合并冲突，并检查已安装 profile 中哪些包的 `@deepseek-ai/dsh-*` peer 范围不接受候选版本。

只有干净审核完成后才可执行“隔离验证”。插件会从已审核的本地提交创建 detached 临时 Git worktree，在不提交的情况下合并准确的官方 SHA，然后通过 DSH subprocess 服务依次运行配置的字面 argv 命令。默认 bundle 执行 `pnpm install --frozen-lockfile` 和 `pnpm run build`。全部通过后只在内存中生成一个不透明审批计划，不会修改正在使用的仓库。

“确认合并”会再次核对仓库 HEAD、已拉取的官方 ref 和干净状态是否仍与计划一致，然后创建带时间戳的恢复分支，并合并已验证的准确官方 SHA。它不会更新一个仍在移动的分支名，不会自动解决冲突，也不会修改 profile 插件。合并成功后页面会显示恢复分支，并要求重启。

自动模式执行与人工流程完全相同的审核、隔离验证、过期计划复核、恢复分支创建和准确 SHA 合并，只是不需要点击按钮。遇到未提交文件、文本冲突、profile peer 不兼容、验证失败或仓库状态变化时，它都会在修改前停止。本地提交已经包含官方提交时，即使本地还有额外提交，也会判定为已是最新。可选 Web bundle 会在启动 30 秒后执行首次自动审核，之后每六小时检查一次；配置 `automatic: false` 可保留全人工流程。

## 配置

- `repository`：要审核的仓库；显式默认值为进程工作目录。
- `remote` / `branch`：要拉取的官方 ref；默认 `origin` / `master`。
- `profileDir`：检查 DSH peer 兼容性的已安装 profile；省略即关闭 profile 检查。
- `validationCommands`：在候选 worktree 中依次执行的 argv 数组；这些值不会经过 shell 解析。
- `backupBranchPrefix`：恢复分支前缀。
- `maxOutputBytes`、`graceMs`、`timeoutMs`：子进程输出与生命周期限制。
- `requestMaxBytes`：本机控制器接受的 JSON 请求体上限。
- `automatic`：无需点击即可运行完整安全门控事务；插件 API 默认 `false`，可选 bundle 默认启用。
- `automaticStartupDelayMs` / `automaticIntervalMs`：首次运行延迟和后续审核间隔。

本包同时也是针对 `web` profile 的可选 bundle 层。使用 `dsh plugin --profile web add @deepseek-ai/dsh-update-guardian` 安装；bundle 与双端插件共用一个包，使第三方 profile 安装后，浏览器加载器可以直接解析该包。即使主 Web 服务器监听所有网卡，控制器仍会拒绝非回环客户端和跨源浏览器请求。

## 模型体验

无。本包不提供工具、提示词、会话事件或任何模型可见状态。

#### KV Cache 影响

无；更新流程不会组装模型请求。

## 已知限制与暂缓事项

- Git 能干净合并且构建成功，仍不能证明所有行为都具备语义兼容性。部署应在 `validationCommands` 中加入相关测试和 smoke。
- Profile 检查会用候选 DSH 版本核对已安装包的 manifest；它不会下载或批准一个尚未安装的第三方插件版本。要检查该版本的 peer 声明，需先在独立位置暂存该版本。
- 插件不会重启承载自己的进程。仓库桌面封装可以观察 `restartRequired`，只停止它自己启动的 Web 服务，重新构建新检出并重启；外部宿主仍需由操作者控制重启。
