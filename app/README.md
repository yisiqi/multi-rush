# 乘法竞速赛 · React Native (Expo)

> 跨平台原生版本。一套代码同时产出 **iPhone / iPad / Android / Web**。
> 母项目（Web 版）在仓库根目录，设计系统在 `../skin/`。

## 为什么是 Expo 而不是 React Native CLI

- 不需要本地 Xcode / Android Studio 就能开发（EAS 云构建）
- `expo-router` 文件式路由，四个屏的导航不用写配置
- `expo-audio` / `expo-haptics` 等官方模块，避免了 RN 生态里第三方库的兼容坑
- 需要上架时 `eas build` 直接出 IPA，不用改代码

## 快速开始

> Node 版本需满足 Expo SDK 58 的要求：`^22.13.0 || ^24.3.0 || ^26.0.0 || >=27.0.0`。

```bash
npm ci                  # 首次按 package-lock.json 还原依赖
npx expo start          # 扫码用 Expo Go 跑（iPhone/iPad 最快）
npx expo start --web    # 浏览器
npx tsc --noEmit        # 类型检查
npx expo lint           # 代码检查
npx expo-doctor         # 依赖体检
```

> 没有本地 Xcode 时，iOS 真机验证请用 **Expo Go 扫码**；需要独立安装包 / 上架时走 EAS。
> Web 端可用 `npx expo export --platform web` 产出静态站点。
>
> 沙箱环境里 `~/.expo` 不可写时，用 `HOME="$PWD/.expo-home" npx expo ...` 绕开（目录已加进 `.gitignore`）。

## 目录

```
src/
├── app/                     ← Expo Router 路由（每个文件是一个屏）
│   ├── _layout.tsx            根布局：安全区 + 主题 + 存档加载门
│   ├── profiles.tsx           选择存档 / 排行榜 / 新建与密码
│   ├── index.tsx              藏宝地图（含选幕 / 外观弹层）
│   ├── play.tsx               限时答题
│   ├── result.tsx             结算
│   └── album.tsx              拼图收集册
├── core/                    ← 框架无关，可直接单测
│   ├── types.ts               数据类型（与 Web 版 schema 一致）
│   ├── difficulty.ts          共用五档难度配置与出题入口
│   ├── storage.ts             当前存档数据 + 成绩合并
│   ├── profiles.ts            多存档：冷启动选档 / PIN 保护 / 排行榜
│   ├── sha256.ts              PIN 散列（纯 TS，无原生依赖）
│   ├── audio.ts               expo-audio 音效引擎
│   ├── haptics.ts             expo-haptics 触感反馈
│   └── run.ts                 结算结果传递槽
├── components/
│   ├── icons.ts               26 个图标（从设计系统 SVG 自动生成）
│   ├── ui.tsx                 Panel / Button / Keypad / PuzzleGrid / StarRow / Dots
│   ├── map-board.tsx          藏宝地图（底图 + 六节航标）
│   ├── sheet.tsx              Modal 版弹层 / 确认框
│   ├── level-sheet.tsx        选幕层
│   ├── theme-sheet.tsx        外观设置
│   ├── puzzle-fly.tsx         拼图碎片飞入层
│   └── pin-prompt.tsx         4 位 PIN 输入
└── theme/
    ├── colors.ts              设计 token（从 CSS 变量自动抽取）
    ├── metrics.ts             间距 / 圆角 / 字号 / 断点
    ├── ThemeProvider.tsx      日间 / 夜间 / 跟随系统
    └── useReducedMotion.ts    减少动态效果
assets/
├── images/                    场景插画（SVG 预渲染成 PNG，2~3 倍图）
└── audio/                     界面音效与原创节奏短音效（rhythm/，与 Web 共用）
```

> **数值配置不在本工程内**：难度权重、每题时限、连击/金币/星级、掌握度、
> 解锁条件、排行榜权重、PIN 参数等全部来自仓库根
> [`config/gameplay.js`](../config/gameplay.js)，与 Web 版共用同一份 `config + rules`。
> `metro.config.js` 的 `watchFolders` 允许跨目录 import；本工程不再内联这些数值，
> 改数值只改那一处（说明见 [数值配置](../docs/数值配置.md)）。

## 与 Web 版的差异

| 项 | Web 版 | RN 版 |
|---|---|---|
| 样式 | 799 行 CSS | RN StyleSheet，**token 自动从 CSS 抽取** |
| 布局 | CSS Grid / 媒体查询 | Flexbox + `useWindowDimensions` |
| 图标 | SVG sprite `<use>` | `react-native-svg` 的 `SvgXml` |
| 插画 | 运行时加载 SVG | **构建前预渲染成 PNG**（复杂 SVG 直接渲会掉帧） |
| 计时 | rAF 改 DOM | rAF 改 state，**隔离在 `TimerHeader` 内**，不刷新整页 |
| 存档 | localStorage | AsyncStorage（接口保持同构） |
| 数值配置 | `config/gameplay.js`（`window.Gameplay`） | **同一份** `config/gameplay.js`（跨目录 import，只读） |
| 音效 | HTMLAudioElement | expo-audio 的 `createAudioPlayer` |
| 动效 | CSS keyframes / Web Animations | RN `Animated`（时序与 `design/motion` 对齐） |
| 拼图飞入 | DOM 元素 + WAAPI 关键帧 | 覆盖层 `Animated` 插值，与网格同一套裁切算法 |
| 弹层 | `<dialog>` | `Modal` + 遮罩（手机贴底 / 平板居中） |
| 触感 | 无 | expo-haptics（确认 / 答对 / 奖励，跟声音开关联动） |
| 减少动态效果 | `prefers-reduced-motion` | `AccessibilityInfo` + Web `matchMedia` |
| 存档 | 单存档 localStorage | **多存档 + 4 位 PIN + 排行榜**（AsyncStorage） |
| 冷启动 | 直接进地图 | 先进「选择存档」页，可「继续上次」 |

## 设计 token 是怎么迁过来的

Web 版的设计变量在 `skin/ui.css` 和 `skin/game-skin.css` 的 `:root` 里。
RN 不能读 CSS，所以用脚本解析出 `--xxx: value` 对，生成 `src/theme/colors.ts`：

```bash
# 日间 35 个 token，夜间 31 个覆盖项
node ../tools/extract-design-tokens.mjs   # 脚本在仓库根 tools/
```

这样**改配色只需要改 CSS，再重新生成**，两边不会漂。

## 已验证

| 项 | 结果 |
|---|---|
| TypeScript | ✅ 0 error（`tsc --noEmit`） |
| ESLint (`expo lint`) | ✅ 0 problem |
| `expo-doctor` | ✅ 20/20（上游发新补丁后另有一条 out of date 提示，见 [迭代记录](../docs/rn-迭代记录.md) §6.2） |
| Web 构建 | ✅ `expo export --platform web`，6 条静态路由 |
| 端到端 · 通关 | ✅ 地图 → 一幕 10 题全对 → 三星 → 拼图点亮 → 金币入账 |
| 端到端 · 失败 / 超时 | ✅ 答错即失败、超时判未回答，均给出正确算式回顾 |
| 端到端 · 一节拼图集齐 | ✅ 第 6 幕通过后 6/6 拼图 + 「藏宝图已集齐」 |
| 拼图碎片飞入 | ✅ 首通时碎片沿 sin 弧线 380ms 飞入目标格，落位后点亮插画 |
| 拼图 3×2 裁切 | ✅ 显式两行三列 + 宽度取整，iPad 横屏不再错位（收集册 / 结算同源） |
| 选幕 / 解锁 | ✅ 幕解锁按「上一幕已通过」，节解锁按前一节 6/6 |
| 双主题 | ✅ 日间 / 夜间 / 跟随系统，选择写入存档 |
| 弹层 | ✅ 选幕、外观、离开确认、后台暂停恢复 |
| 暂停语义 | ✅ 离开确认 / 切后台冻结本题计时与连击，返回后继续 |
| 连击 | 优秀及以上连击，连续极致叠加光环、粒子和触感，合格及以下断连 |
| 实体键盘（Web） | ✅ 数字 / Enter / 空格 / Backspace / Esc |
| 横竖屏切换 | ✅ 保持本题、输入缓冲、计时与页面 |
| iPad 横屏 | ✅ 地图 642×756 铺左栏、右侧标题 / 进度 / 按钮三段式；答题面板 1150 宽、按键 104pt；结算面板 1150×559；主页禁止上下滑动 |
| 多存档 | ✅ 冷启动先选档；每份存档独立进度、逐题难度、主题和音效设置；旧版单存档自动迁移成「旧存档」 |
| 存档密码 | ✅ 4 位数字 PIN（加盐多轮 SHA-256，不存明文）；进入需校验，错误有提示 |
| 排行榜 | ✅ 进入前可见，按 星星 > 拼图 > 金币 折算排序，前三名高亮 |
| 存档管理 | ✅ 新建 / 改名 / 设置与取消密码 / 删除（二次确认） |
| 手机横屏 | ✅ 左图右按钮，按钮放宽到 380，一屏放下 |
| 五种视口 | ✅ 390×844 / 430×932 / 834×1112 / 932×430 / 1440×900，无溢出、无第三列换行 |
| 减少动态效果 | ✅ 跳过入场等待与位移动画 |
| 控制台错误 | ✅ 无 |

## 文档

- [RN 迭代记录](../docs/rn-迭代记录.md) — 需求变更、设计决策、验收清单
- [原生构建与真机验收](../docs/原生构建与真机验收.md) — 签名、构建、安装与排错
- [React 跨平台方案](../docs/react-跨平台方案.md) — 选型与复用率结论

## 待办

- [ ] 错题本页面（`mastery` 已按存档记录，缺 UI）
- [ ] 数据统计页面（存档已记录 `history` 流水，缺 UI）
- [ ] 节难度递进（目前六节共用同一套幕参数，与 Web 版一致）
- [ ] App Store / Play 上架：`eas.json` + 商店素材
- [ ] 真机性能与音频延迟验收（需 Expo Go 或 development build）

## 界面

| 地图（夜间） | 地图（日间） |
|---|---|
| ![夜间地图](../shots/rn/home-phone-night.png) | ![日间地图](../shots/rn/home-phone-day.png) |

| 选幕 | 答题 |
|---|---|
| ![选幕](../shots/rn/level-sheet.png) | ![答题](../shots/rn/play-phone.png) |

| 选择存档（含排行榜） | 存档密码 |
|---|---|
| ![选档](../shots/rn/profiles-ipad-landscape.png) | ![密码](../shots/rn/profiles-pin-prompt.png) |

| 结算（三星） | 拼图碎片飞入 |
|---|---|
| ![结算](../shots/rn/result-success-phone.png) | ![飞入](../shots/rn/result-puzzle-fly.png) |

| 拼图收集册 | 拼图集齐 |
|---|---|
| ![收集册](../shots/rn/album-phone.png) | ![集齐](../shots/rn/result-chapter-complete.png) |

iPad 横屏（地图左、操作右，整屏铺满、不可滚动）：

| iPad 横屏 · 地图 | iPad 横屏 · 答题 |
|---|---|
| ![iPad 横屏地图](../shots/rn/home-ipad-landscape-day.png) | ![iPad 横屏答题](../shots/rn/play-ipad-landscape-day.png) |

其他尺寸：

| iPad 竖屏 | 手机横屏 · 答题 |
|---|---|
| ![iPad 竖屏](../shots/rn/home-tablet.png) | ![手机横屏答题](../shots/rn/play-landscape.png) |
