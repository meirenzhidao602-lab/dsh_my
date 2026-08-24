# DeepSeek Harness Desktop (E-drive installation)

English | [中文](README.zh.md)

This project wraps the DeepSeek Harness Web application as a desktop app while preserving the Web interface and features.

Before starting the Web service, the wrapper compares Git `HEAD` with `.dsh-build/client-build-environment.json`. A changed checkout is prepared with `pnpm install --frozen-lockfile` and `pnpm run build`; the service starts only when the resulting build record identifies that checkout. Before each owned-service start, the wrapper removes the task-board ledger lock only when its valid PID is absent, or Windows reports that the reused PID belongs to a non-Node application, and the lock contents remain unchanged during inspection. Active Node.js owners, malformed locks, lookup failures, and concurrently replaced locks remain untouched. When the update guardian reports an applied update, the wrapper stops only the service process it owns, relaunches, and passes through the same preparation. A Web service started outside this wrapper is never restarted automatically.

An owned Web process that exits during startup makes the connection page fail promptly instead of waiting for the complete startup timeout. The page shows the configured endpoint and a concise failure, writes the complete subprocess output to `<DSH_HOME>/desktop-server.log`, and retries repository preparation and service startup when requested.

The Windows main window uses the native movable frame, including drag-to-move, drag-to-restore from maximized state, edge snapping, and the standard caption controls. Closing the native frame still hides the application to the system tray.

On Windows, the wrapper renders `dsh-pet` in a separate transparent always-on-top window. The pet can be dragged across the complete virtual desktop, including over other applications. Transparent pixels pass mouse input through; only the sprite, bubbles, hover panel, and summon button receive input. The pet remains active when the main window hides to the system tray and closes with the application.

- Project: `E:\deepseek_harness\desktop-app`
- Default URL: `http://127.0.0.1:3080/`
- Dependencies and caches stay on the E drive after running `E:\deepseek_harness\agent-scripts\setup-e-env.bat`.

## Start

```bash
cd /d E:\deepseek_harness\desktop-app
npm install
npm start
```

You can also double-click `启动DeepSeekApp.bat`.

Deployment overrides:

- `DEEPSEEK_APP_URL` selects the local URL and the host/port passed to `dsh web`.
- `DSH_HOME` selects the profile and settings directory.
- `DSH_NODE_BIN` and `DSH_PNPM_BIN` select the Node.js and pnpm executables.
- `DEEPSEEK_UPDATE_POLL_MS` and `DEEPSEEK_SERVER_STOP_TIMEOUT_MS` tune update observation and owned-process shutdown.

## Package an executable

```bash
npm run dist
```

The output is written under `dist/`.

## Icon

- `icon.png`: generated automatically at startup; it can be replaced with an official whale-girl image.
- `assets/whale-girl.svg`: vector source.

## Frontend design

The local GPT relay tool can generate a frontend design draft:

```bash
cd /d E:\deepseek_harness\agent-scripts
node llm-design-tool.mjs
```

The result is written to `E:\deepseek_harness\agent-scripts\output\frontend-design.html`.
