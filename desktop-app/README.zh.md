# DeepSeek Harness 桌面版（E 盘版）

[English](README.md) | 中文

把网页版 DeepSeek Harness 封装成桌面 App，界面和功能与网页版保持一致。

启动 Web 服务前，桌面封装会比较 Git `HEAD` 与 `.dsh-build/client-build-environment.json`。检出发生变化时，它会执行 `pnpm install --frozen-lockfile` 和 `pnpm run build`；只有构建记录指向当前检出后才启动服务。每次启动自有服务前，封装只在任务看板锁中包含有效 PID、该 PID 已不存在或 Windows 确认复用该 PID 的是非 Node 应用，且检查期间锁内容未变化时删除该锁。活动 Node.js 所有者、格式错误的锁、查询失败或被其他进程同时替换的锁均保持不变。更新守护插件报告更新已应用时，封装只停止自己拥有的服务进程，重新启动自身，并再次执行相同准备。由其他方式启动的 Web 服务绝不会被自动重启。

自有 Web 进程在启动期间退出时，连接页会立即报告失败，不会等待完整启动超时。该页面显示实际配置的地址和简明错误，将完整子进程输出写入 `<DSH_HOME>/desktop-server.log`，并可按需重新执行仓库准备与服务启动。

Windows 主窗口使用可移动的原生边框，支持拖动窗口、从最大化状态拖动还原、贴边吸附和标准标题栏按钮。通过原生关闭按钮关闭窗口时，应用仍会隐藏到系统托盘。

Windows 桌面版会把 `dsh-pet` 渲染到独立的透明置顶窗口。桌宠可以跨越主窗口和其他应用在整个虚拟桌面上拖动；透明区域穿透鼠标，只有精灵、气泡、悬浮面板和召唤按钮接收输入。主窗口隐藏到托盘后桌宠继续运行，应用退出时桌宠窗口一并关闭。

- 项目位置：`E:\deepseek_harness\desktop-app`
- 默认地址：`http://127.0.0.1:3080/`
- 所有依赖、缓存都会放在 E 盘（可先运行 `E:\deepseek_harness\agent-scripts\setup-e-env.bat`）。

## 启动

```bash
cd /d E:\deepseek_harness\desktop-app
npm install
npm start
```

也可以双击 `启动DeepSeekApp.bat`。

部署参数：

- `DEEPSEEK_APP_URL`：选择本机地址，同时决定传给 `dsh web` 的 host 与 port。
- `DSH_HOME`：选择 profile 与设置目录。
- `DSH_NODE_BIN`、`DSH_PNPM_BIN`：选择 Node.js 与 pnpm 可执行文件。
- `DEEPSEEK_UPDATE_POLL_MS`、`DEEPSEEK_SERVER_STOP_TIMEOUT_MS`：调整更新观察间隔与自有进程停止超时。

## 打包成 exe

```bash
npm run dist
```

产物在 `dist/` 下。

## 图标

- `icon.png`：启动时自动生成，可替换成官方鲸鱼娘图片。
- `assets/whale-girl.svg`：矢量源文件。

## 前端设计

前端视觉升级稿可以用本地 GPT 中转工具生成：

```bash
cd /d E:\deepseek_harness\agent-scripts
node llm-design-tool.mjs
```

生成结果在 `E:\deepseek_harness\agent-scripts\output\frontend-design.html`。
