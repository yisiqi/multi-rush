# MultiRush · 藏宝群岛

面向小学二、三年级的 iPhone／iPad 乘法速算游戏。孩子从藏宝地图选择 6 个节之一，限时答题，全对才通过。每一幕首次通过会点亮该节拼图的一块。设计以「第一章 · 藏宝群岛」作为地图场景，6 个节沿航线推进，罗盘、金色航标和确认键共用奖励色。

层级为 1 章 × 6 节 × 每节 6 幕 × 每幕 10~18 题：当前只有一章「藏宝群岛」，章内 6 节，每节 6 幕，每幕 10~18 题；每幕首次全对得该节拼图一块，6 块拼成该节完整拼图。层级与文案口径以 [docs/术语表.md](../docs/术语表.md) 为准。

## 评审与开发入口

| 内容 | 文件 |
| --- | --- |
| iPhone 竖屏、iPad 横屏总览 | [效果图](screens/01-device-overview.png) · [矢量原稿](screens/01-device-overview.svg) |
| 选幕、通关、失败回顾、收集册 | [效果图](screens/02-game-flow.png) · [矢量原稿](screens/02-game-flow.svg) |
| iPad 日间／夜间与宽屏场景 | [效果图](screens/03-day-night.png) · [矢量原稿](screens/03-day-night.svg) |
| 可点选的交互原型 | [preview.html](preview.html) |
| 10 个动效，可逐项重播 | [motion/index.html](motion/index.html) |
| 实现约定 | [HANDOFF.md](HANDOFF.md) |

原型从已完成两幕的示例存档开始。可体验切换主题、选幕、答题及结算。原型使用固定演示题，计时、音效开关和奖励显示用于验证界面，声音未接入。正式题库、难度、声音、存档和节解锁由现有游戏引擎接入。原型里的错题本与统计仍显示为开发中。效果图是独立矢量画板，和交互原型共用插画、图标、主要颜色和页面布局，局部间距以该设备上的实现为准。

### 原型直达

| 场景 | 路径 |
| --- | --- |
| 藏宝地图 | `preview.html?theme=day` |
| 夜间选幕 | `preview.html?screen=levels&theme=night` |
| 答题，已经键入两位答案 | `preview.html?screen=play&state=typing&theme=night` |
| 剩 1.42 秒 | `preview.html?screen=play&state=urgent&theme=night` |
| 通过／答错／超时 | `?screen=result&theme=day` · `?screen=result&state=wrong` · `?screen=result&state=timeout` |
| 拼图收集册 | `preview.html?screen=album&theme=day` |

直达答题画面初始冻结，按数字、删除或确认后开始运行演示计时。从地图进入某一幕时按正常时序运行。

## 素材目录

- `assets/scenes/` 收录日夜地图、背景等高线和山海星图。地图 SVG 使用 620 × 730 画板。航线与节热点须共享坐标系。
- `assets/chapters/` 收录 6 节插画。每张 SVG 为 320 × 180，可供节徽章与 3 列 × 2 行拼图共用。
- `assets/icons/` 提供独立 SVG、合并图标库、罗盘、实色奖励星与拼图碎片。功能图标默认用 `currentColor`，按主题着色。
- `motion/` 提供 CSS 关键帧与独立的拼图飞入演示脚本，原生实现可复用动作和时序。
