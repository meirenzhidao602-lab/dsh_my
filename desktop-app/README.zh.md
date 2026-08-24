# DeepSeek Harness 桌面版（E 盘版）

[English](README.md) | 中文

把网页版 DeepSeek Harness 封装成桌面 App，界面和功能与网页版保持一致。

启动 Web 服务前，桌面封装会比较 Git `HEAD` 与 `.dsh-build/client-build-environment.json`。检出发生变化时，它会执行 `pnpm install --frozen-lockfile` 和 `pnpm run build`；只有构建记录指向当前检出后才启动服务。更新守护插件报告更新已应用时，封装只停止自己拥有的服务进程，重新启动自身，并再次通过同一构建门。由其他方式启动的 Web 服务绝不会被自动重启。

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
