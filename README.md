# 乘法竞速赛 · MultiRush

面向小学二、三年级的乘法表速算游戏。藏宝群岛主题，限时答题、全对过关，每关首次通过点亮一块拼图。

两种形态，共享同一套设计系统与玩法规则：

| 形态 | 入口 | 说明 |
|---|---|---|
| **Web 版**（v0.3） | 双击 `index.html` | 无需构建、无需联网 |
| **原生版**（React Native / Expo） | [`app/`](app/README.md) | 一套代码产出 iPhone / iPad / Android / Web |

![界面总览](shots/v03/overview.png)

---

## 玩法

- 六章「藏宝群岛」，每章 6 关，每关 10~18 题
- **每题独立倒计时**，倒计时归零判「未回答」
- 时限内可自由输入、退格修改；**按 ✓ 或 Enter 才提交**
- **全对才能过关**，答错即本关失败，可无限重试
- 答对累计连击，连击越高音高越高、窗口越宽容
- 首次通过点亮一块拼图，集齐 6 块得到完整藏宝图

## 核心设计

| 模块 | 说明 |
|---|---|
| 难度模型 | 五档权重（`7×7`、`8×8` 等平方数降权，`7×8`、`8×9` 升权）+ 个人掌握度修正 |
| 题目生成 | 分层抽样，保证每关难度分布可控、不重复知识点 |
| 计时 | 毫秒级；思考时间 / 输入时间 / 确认时间分开记录 |
| 自适应 | 错题按间隔重现，掌握度低的知识点权重自动升高 |
| 激励 | Tower Bloxx 原版音效 30 个 + 设计系统动效（见 `docs/激励系统研究.md`） |

## 目录

```
index.html              游戏入口
src/                    引擎与 UI
  game.js               主逻辑（输入状态机 / 每题倒计时 / 结算）
  difficulty.js         难度模型与题目生成
  audio.js              音效引擎
  fx.js                 粒子层
  game.css              运行期补充样式
skin/                   藏宝群岛设计系统（CSS + 插画 + 图标）
assets/audio/           音效素材（Tower Bloxx 原版转码）
design/                 设计交付物：交互原型、效果图、动效手册
docs/                   策划案、激励系统研究、重构说明
legacy/                 v0.1 / v0.2 旧界面存档
tools/                  截图与响应式验收脚本
```

## 开发

```bash
# 响应式 + 主题验收（四视口）
node tools/responsive.mjs "file://$PWD/index.html?theme=day" /tmp/r-home
node tools/responsive.mjs "file://$PWD/index.html?theme=night" /tmp/r-play --js='__MR.Game.start(1,3)'
```

预览主题：`index.html?theme=day` / `?theme=night`（不写入存档）。

调试钩子：`window.__MR = { Save, Game, UI, Input, Theme, Juice, FX, SFX }`

## 文档

- [策划案](docs/策划案-v0.1.md) — 玩法结构、难度模型、计时系统、技术方案
- [激励系统研究](docs/激励系统研究.md) — Tower Bloxx 音效解剖与移植方案
- [v0.3 重构说明](docs/v0.3-重构说明.md) — 设计系统接入记录
- [设计交接](design/HANDOFF.md) — 响应式规则、外观状态、动效时序

## 原生版进度

`app/` 已完成地图 / 选关 / 答题 / 结算 / 收集册五屏，玩法与 Web 版等价：
难度模型、每题独立倒计时、显式确认、星级、拼图、金币、掌握度全部复用。

验收记录与待办见 [app/README.md](app/README.md)；路线决策与缺口补齐记录见
[React 跨平台方案](docs/react-跨平台方案.md)。

## 待办

- [ ] 错题本页面（两版共缺）
- [ ] 数据统计页面（两版共缺）
- [ ] 章节难度递进（目前六章共用同一套关卡参数）
- [ ] 拼图集齐后的解锁描边动画
- [ ] 原生版：拼图碎片弧线飞入、EAS 上架配置、真机验收
