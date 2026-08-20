# Agent Note: 独立桌面宠物窗口

Status: implemented

[English](2026-08-19-detached-desktop-pet-window.md) | 中文

## Problem

已安装的 `dsh-pet` 客户端把桌宠渲染为 Web document 下的 fixed React portal。拖动坐标受 `window.innerWidth` 和 `window.innerHeight` 限制，因此桌宠无法离开主 BrowserWindow，并会在主窗口隐藏时消失。提高 z-index 或更换 CSS 定位方式都不能跨越操作系统窗口边界。

## Decision

Windows 桌面封装拥有第二个无边框、透明、置顶的 BrowserWindow，其范围是所有已连接显示器的并集。它通过桌宠窗口查询标记加载普通本地 Web 组合，因此沿用已安装插件的 host API、当前精灵、动画轨道、互动、设置和持久化的 right/bottom 坐标。它的 preload 隐藏所有非桌宠节点，只显示插件的全局 root、portal、气泡、面板和召唤按钮。主窗口 preload 则隐藏重复的内嵌桌宠。

透明覆盖层默认忽略鼠标输入，让透明像素把点击和滚轮交给下方应用。转发的指针移动仅在指针位于桌宠 portal 或召唤按钮上时启用命中，并在离开后恢复穿透。renderer 保持可聚焦以支持改名输入，并关闭后台节流，使主窗口隐藏到托盘后动画与轮询仍继续。点击会话气泡会唤起主窗口。显示器添加、移除和参数变更事件会让覆盖层重新匹配当前虚拟桌面；退出应用会同时关闭两个窗口。桌宠窗口加载失败时只销毁该窗口，不会阻止主应用加载。

## Verification

隔离 Electron 实例包含一个普通页面和一个 `dsh-pet-window` 页面。普通页面的两个桌宠节点均为 `display: none`；桌宠页面的 body 完全透明，viewport 为与当前虚拟桌面一致的 `2560×1392`，并且只有一个可见、可交互的桌宠区域。其余 body 子节点（包括第三方全局侧边栏浮层）均为 `display: none` 且没有布局盒。指针探测依次得到空白处穿透、桌宠上接管、离开后恢复穿透。拖动把桌宠从 x=2280 移到 x=1486，新 host 坐标成功持久化，检查结束后恢复原坐标。独立 renderer 中的精灵背景帧持续前进。

## Alternatives considered

**继续把桌宠放在主 Web document 中。** CSS 只能在所属 BrowserWindow 内移动和叠放元素，无法提供桌面级位置，也无法在主窗口隐藏后继续显示。

**让一个小透明窗口跟随精灵移动。** 每次拖动都调整小窗口可降低透明区域成本，但气泡、改名界面、悬浮面板和多会话气泡栈可能越过窗口边界并被裁切；该方案还要转换每个插件局部坐标并响应内容尺寸变化。

**在本地 Electron 页面中重新实现桌宠。** 精简页面不必加载第二个 Web renderer，但会重复第三方插件的动画序列、host 轮询、互动、设置、本地化和未来宠物 manifest 变更。

## Consequences

即使主窗口隐藏，桌宠仍能显示在其他应用上方并可在桌面范围内拖动。浏览器部署继续使用插件原有的页面内行为。桌面封装会增加一个 renderer 和一块虚拟桌面大小的透明区域。桌宠隔离有意依赖插件稳定的 `data-dsh-pet-root`、召唤标记、portal z-index 和精灵按钮；如果上游同时更改这些标识，两份 preload 需要同步更新。
