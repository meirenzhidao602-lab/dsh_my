# Agent Note: 桌面标题栏占有独立布局行

Status: implemented
Archived: 2026-08-20

[English](2026-08-19-desktop-titlebar-layout-row.md) | 中文

## Problem

无边框 Windows 标题栏以 fixed 覆盖层渲染，而 AppFrame 通过顶部 padding 进行补偿。标题栏、各栏头部、外壳覆盖层与缩放手柄因此处于彼此独立的坐标系，交互区域可能重叠，各栏几何关系也无法建立标题栏边界。主题呈现器还会提供计算后的 `rgb(...)` 背景色，但本地 Electron 封装只接受十六进制输入，导致深色内容下方的 BrowserWindow 底色仍为白色。

## Decision

AppFrame 将桌面 chrome 作为布局几何的一部分。当 preload 暴露 Windows 窗口控制时，frame 把 40px 的第一行分配给 `WindowControls`；侧边栏、会话区、详情栏、外壳覆盖层和缩放手柄只占第二行。缺少该 bridge 时，第一行高度归零，从而保持浏览器布局。只有标题栏是 Electron 拖动区，标题栏按钮组是明确的非拖动区。

可选 preload 能力使用一份由 frame、窗口控制和主题呈现器共同引用的内部 TypeScript 声明。主题应用继续从计算后的 body 背景色派生标题栏填充色和 BrowserWindow 底色。桌面封装把计算后的 `rgb(...)` 值规范化为窗口背景操作接受的十六进制格式。

## Verification

组件测试覆盖浏览器中不渲染标题栏、桌面布局行预留、三个标题栏按钮操作、最大化到还原的显示切换、监听器释放和主题颜色转发。现有 AppFrame 测试继续覆盖标题栏存在或缺失时的侧边栏与详情栏让步、收起、缩放和拖动行为。

## Alternatives considered

**保留 fixed 标题栏并逐一补偿所有表面。** 为 frame 添加 padding 并分别偏移覆盖层和手柄，会让同一边界重复出现在无关 selector 中；增加新的交互头部后仍会重新产生重叠。

**在 Windows 上使用原生标题栏 overlay 控制。** 该方案可以移除自绘标题栏按钮，但不会让标题栏成为内容布局行，还会重新引入无边框外壳原本要控制的平台间距与颜色行为。

## Consequences

桌面 chrome 与应用内容共享一个由网格定义的边界，因此展开或缩放各栏时，内容不会进入标题栏按钮下方。普通浏览器保持现有三栏尺寸。frame 会携带一个仅供桌面使用的 CSS 变量和数据属性，本地桌面封装必须让 preload bridge 与浏览器端内部声明保持同步。
