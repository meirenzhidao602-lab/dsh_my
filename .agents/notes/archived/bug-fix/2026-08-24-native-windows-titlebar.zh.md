# Agent Note: 桌面封装使用 Windows 原生标题栏

Status: implemented
Archived: 2026-08-25

[English](2026-08-24-native-windows-titlebar.md) | 中文

## Problem

Windows 桌面封装移除了操作系统边框，并依赖一个由 renderer 拥有的 CSS 拖动区域。应用完成加载后，即使标题栏按钮能够工作，标题栏仍可能无法可靠移动窗口，也无法保证具备从最大化状态拖动还原的原生行为。Web 服务成功启动并不能证明桌面窗口仍然可以正常操作。

## Decision

Windows 主 BrowserWindow 显式启用 `frame` 和 `movable`。它的 preload 不发布可选的无边框窗口控制 bridge，因此 AppFrame 不分配 renderer 标题栏行；窗口拖动、从最大化状态拖动还原、贴边吸附、最小化、最大化、还原和关闭均由 Windows 边框负责。应用运行期间，既有的关闭监听器仍把原生关闭转换为隐藏到托盘。macOS 和 Linux 保留既有的隐藏标题栏选项，独立桌宠仍使用单独的无边框透明窗口。

平台选项解析器是一个由桌面测试命令覆盖的纯模块。独立桌宠使用不同的内部窗口标题，使桌面验收能够选择返回的主窗口，而不会误选覆盖整个虚拟桌面的透明窗口。验收会启动真实快捷方式，打开原生系统菜单，确认“移动”可用，并通过操作系统移动命令改变捕获到的窗口原点，同时服务保持在线。

## Alternatives considered

**保留 CSS 拖动区域。** 这种方式可以保留匹配主题的自绘标题栏，但窗口移动仍依赖 renderer 组合，也不能直接继承完整的 Windows 标题栏行为。

**通过 IPC 实现指针驱动的窗口移动。** 这种方式可以复现基本移动，但需要在应用代码中重复实现 Windows 的还原、吸附、缩放和多显示器行为。

## Consequences

Windows 提供可靠的可移动标题栏和标准标题栏行为。标题栏跟随操作系统主题，而不是所选 DSH 皮肤；其原生高度会略微减少 Web 内容区域。由 renderer 拥有的标题栏能力仍可供显式暴露其可选 bridge 的其他 shell 使用。
