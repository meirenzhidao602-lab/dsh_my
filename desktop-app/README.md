# DeepSeek Harness Desktop (E-drive installation)

English | [中文](README.zh.md)

This project wraps the DeepSeek Harness Web application as a desktop app while preserving the Web interface and features.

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
