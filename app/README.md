# 乘法竞速赛 · React Native (Expo)

> 跨平台原生版本。一套代码同时产出 **iPhone / iPad / Android / Web**。
> 母项目（Web 版）在仓库根目录，设计系统在 `../skin/`。

## 为什么是 Expo 而不是 React Native CLI

- 不需要本地 Xcode / Android Studio 就能开发（EAS 云构建）
- `expo-router` 文件式路由，四个屏的导航不用写配置
- `expo-audio` / `expo-haptics` 等官方模块，避免了 RN 生态里第三方库的兼容坑
- 需要上架时 `eas build` 直接出 IPA，不用改代码

## 快速开始

```bash
npm install
npx expo start          # 扫码用 Expo Go 跑（iPhone/iPad 最快）
npx expo start --web    # 浏览器
npx tsc --noEmit        # 类型检查
npx expo lint           # 代码检查
npx expo-doctor         # 依赖体检
```

> 本机没有 Xcode，所以 iOS 真机验证请用 **Expo Go 扫码**。
> Web 端可用 `npx expo export --platform web` 产出静态站点。

## 目录

```
src/
├── app/                     ← Expo Router 路由（每个文件是一个屏）
│   ├── _layout.tsx            根布局：安全区 + 主题 + 存档加载门
│   ├── index.tsx              藏宝地图
│   ├── play.tsx               限时答题
│   └── result.tsx             结算
├── core/                    ← 框架无关，可直接单测
│   ├── types.ts               数据类型（与 Web 版 schema 一致）
│   ├── difficulty.ts          五档难度 + 出题算法（从 Web 版移植）
│   ├── storage.ts             AsyncStorage 存档适配
│   ├── audio.ts               expo-audio 音效引擎
│   └── run.ts                 结算结果传递槽
├── components/
│   ├── icons.ts               26 个图标（从设计系统 SVG 自动生成）
│   └── ui.tsx                 Panel / Button / Keypad / PuzzleGrid / Dots
└── theme/
    ├── colors.ts              设计 token（从 CSS 变量自动抽取）
    ├── metrics.ts             间距 / 圆角 / 字号 / 断点
    └── ThemeProvider.tsx      日间 / 夜间 / 跟随系统
assets/
├── images/                    场景插画（SVG 预渲染成 PNG，2~3 倍图）
└── audio/                     30 个音效（Tower Bloxx 原版）
```

## 与 Web 版的差异

| 项 | Web 版 | RN 版 |
|---|---|---|
| 样式 | 799 行 CSS | RN StyleSheet，**token 自动从 CSS 抽取** |
| 布局 | CSS Grid / 媒体查询 | Flexbox + `useWindowDimensions` |
| 图标 | SVG sprite `<use>` | `react-native-svg` 的 `SvgXml` |
| 插画 | 运行时加载 SVG | **构建前预渲染成 PNG**（复杂 SVG 直接渲会掉帧） |
| 计时 | rAF 改 DOM | rAF 改 state，**隔离在 `TimerHeader` 内**，不刷新整页 |
| 存档 | localStorage | AsyncStorage（接口保持同构） |
| 音效 | HTMLAudioElement | expo-audio 的 `createAudioPlayer` |
| 动效 | CSS keyframes | 暂未接入（下一步接 Reanimated） |

## 设计 token 是怎么迁过来的

Web 版的设计变量在 `skin/ui.css` 和 `skin/game-skin.css` 的 `:root` 里。
RN 不能读 CSS，所以用脚本解析出 `--xxx: value` 对，生成 `src/theme/colors.ts`：

```bash
# 日间 35 个 token，夜间 31 个覆盖项
node scripts/extract-tokens.mjs   # （脚本见仓库根 tools/）
```

这样**改配色只需要改 CSS，再重新生成**，两边不会漂。

## 已验证

| 项 | 结果 |
|---|---|
| TypeScript | ✅ 0 error |
| ESLint (`expo lint`) | ✅ 0 problem |
| `expo-doctor` | ✅ 20/20 |
| Web 构建 | ✅ `expo export --platform web` |
| 端到端 | ✅ 地图 → 10 题全对 → 三星结算 → 拼图点亮 |
| 双主题 | ✅ 日间 / 夜间 |
| 控制台错误 | ✅ 无 |

## 待办

- [ ] 动效：按键回弹、题目入场、答对/答错反馈（迁移 `motion.css` 的时序到 Reanimated）
- [ ] 触感反馈（expo-haptics，已在依赖里）
- [ ] 拼图收集册页
- [ ] 横竖屏切换保持答题状态
- [ ] EAS 配置与上架素材
