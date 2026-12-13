/* ============================================================================
 *  GAMEPLAY — MultiRush 唯一数值与公式配置源
 *
 *  为什么要有这个文件
 *    Web 版（index.html + src/*.js）和原生版（app/，Expo）共享同一套玩法，
 *    以前两边的难度表、时限、金币公式、掌握度算法各抄了一份，改数值要改两处，
 *    很容易悄悄漂移。现在所有「可调数值」集中在本文件，「计算公式」以纯函数
 *    形式放在 rules 里，两边都只引用这里：
 *
 *      Web  ：<script src="config/gameplay.js"> → window.Gameplay.{config,rules}
 *      原生 ：import { config, rules } from '../../../config/gameplay'
 *
 *  怎么改
 *    - 只改数值：直接改 config 里对应字段，刷新即生效（原生版重新打包）。
 *    - 改公式：改 rules 里的函数；两边会同时生效，不需要各改一遍。
 *    - 改完跑 `node tools/check-config.mjs` 自检：题数/分布/知识点覆盖/
 *      星级/金币/掌握度等不变量会全部验一遍。
 *
 *  字段说明与调参示例见 docs/数值配置.md。
 *  ⚠️ 本文件必须保持「零依赖、纯 JS、可被 <script> 直接加载」。
 * ==========================================================================*/
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Gameplay = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ==========================================================================
   *  一、原始数值
   * ==========================================================================*/

  const config = {
    /* ── 版本与本文件自身的信息 ───────────────────────────────────────── */
    meta: {
      /** 配置结构版本：字段增删改时 +1，方便存档/工具判断兼容性 */
      schema: 6,
      /** 最近一次调参日期（YYYY-MM-DD） */
      updatedAt: '2026-12-13',
    },

    /* ── 存档 ─────────────────────────────────────────────────────────── */
    storage: {
      /** 旧版单存档键：Web 版直接用；原生版首次启动用它迁移 */
      saveKey: 'multirush.save.v1',
      /** 原生版多存档容器的键 */
      profilesKey: 'multirush.profiles.v1',
      /** 存档 schema 版本，写进存档 version 字段 */
      saveVersion: 1,
      /** 每份存档最多保留多少条对局流水（防止无限增长） */
      historyCap: 500,
    },

    /* ── 新存档默认设置 ───────────────────────────────────────────────── */
    defaults: {
      settings: {
        sound: true,
        /** 'auto' | 'day' | 'night' */
        theme: 'auto',
        /** 题目分布曲线 0~1：0 = 使用平缓分布，1 = 使用幕的完整分布 */
        curve: 1,
      },
    },

    /* ── 棋盘 / 乘法表范围 / 节 ───────────────────────────────────────── */
    board: {
      /** 最小因数（乘法表起点） */
      minFactor: 1,
      /** 最大因数：1~9 即九九表；改大需同步检查 tiers 的知识点覆盖 */
      maxFactor: 9,
      /** 答案最多几位数字：81 → 2 位 */
      answerMaxDigits: 2,
      /**
       * 第一章的六节以及后续章节复用的地图位置与插画。
       * id 从 1 连续编号；slug 对应 skin/assets/chapters/*.svg；
       * emoji / c1 / c2 仅 Web 版主题使用，原生版忽略。
       * 节数、总拼图数、总幕数都由本数组长度 + levels 长度派生。
       */
      chapters: [
        { id: 1, name: '星空罗盘', emoji: '🧭', slug: '01-compass', c1: '#2b2a7a', c2: '#8b5cf6', poem: '北极星下，指针指向归途' },
        { id: 2, name: '深海宝箱', emoji: '💎', slug: '02-ocean', c1: '#0b4f5e', c2: '#22d3ee', poem: '沉船之底，锁孔藏着潮声' },
        { id: 3, name: '沙漠金字塔', emoji: '🔺', slug: '03-pyramid', c1: '#6b3a10', c2: '#fbbf24', poem: '黄沙之下，法老数着星辰' },
        { id: 4, name: '丛林图腾', emoji: '🗿', slug: '04-jungle', c1: '#14432c', c2: '#4ade80', poem: '藤蔓缠绕，古老的低语' },
        { id: 5, name: '火山熔炉', emoji: '🌋', slug: '05-volcano', c1: '#5c1010', c2: '#fb7185', poem: '烈焰之中，锻造者未眠' },
        { id: 6, name: '极地冰川', emoji: '❄️', slug: '06-glacier', c1: '#123a5c', c2: '#7dd3fc', poem: '极光尽头，时间被冻结' },
      ],
      worlds: [
        { id: 1, title: '第一章 · 藏宝群岛' },
        { id: 2, title: '第二章 · 乘法远航', sections: ['星海航线', '珊瑚海沟', '流沙遗迹', '密林回廊', '烈焰之门', '冰原航标'] },
        { id: 3, title: '第三章 · 除法秘境', sections: ['星辰分阵', '潮汐之钥', '金砂石门', '藤桥迷径', '熔岩秘库', '极光之塔'] },
      ],
    },

    /* ── 拼图 ─────────────────────────────────────────────────────────── */
    puzzle: {
      /** 每节拼图块数：首次通过一幕点亮一块（= 每节幕数） */
      piecesPerChapter: 6,
      /** 拼图切块列数 / 行数（3 × 2 = 6 块，与 piecesPerChapter 保持一致） */
      columns: 3,
      rows: 2,
      /** 节插画宽高比（原生版 PuzzleGrid 按它算格子高度） */
      aspectRatio: 1.79,
    },

    /* ======================================================================
     *  二、题目难度
     * ====================================================================*/

    /**
     * 五档难度表（a ≤ b，a,b ∈ [minFactor, maxFactor]，共 45 个知识点）。
     * 每幕用档位控制题量，同一档内用逐题基础难度和存档练习记录加权抽样。
     *
     *   T0 极简 ×1 恒等 / ×5 规则题        —— 不需记忆
     *   T1 简单 平方数锚点 / ×2 翻倍       —— 靠韵律就能记住，重复收益低
     *   T2 中等 需要真正记忆但不混淆
     *   T3 较难 相邻数相乘，易串味
     *   T4 最难 7×8 / 8×9                  —— 优先作为进阶练习
     */
    tiers: [
      {
        id: 0, name: '极简',
        pairs: [[1, 1], [1, 2], [1, 3], [1, 4], [1, 5], [1, 6], [1, 7], [1, 8], [1, 9], [2, 5]],
      },
      {
        id: 1, name: '简单',
        pairs: [[2, 2], [2, 3], [2, 4], [2, 6], [2, 7], [2, 8], [2, 9], [3, 3], [3, 4], [3, 5],
                [4, 4], [4, 5], [5, 5], [5, 6], [5, 8], [6, 6], [7, 7], [8, 8], [9, 9]],
      },
      {
        id: 2, name: '中等',
        pairs: [[3, 6], [3, 7], [3, 8], [3, 9], [4, 6], [4, 7], [4, 8], [4, 9], [5, 7], [5, 9]],
      },
      {
        id: 3, name: '较难',
        pairs: [[6, 7], [6, 8], [6, 9], [7, 9]],
      },
      {
        id: 4, name: '最难',
        pairs: [[7, 8], [8, 9]],
      },
    ],

    /**
     * 每节 6 幕，同时用这 6 组参数作为整章难度锚点。
     * 实际每幕参数由 levelForSection 根据节、幕位置在相邻锚点间插值。
     *
     *   qTime  每题独立时限（秒）的默认锚点；可用 timing.sectionLimits 指定某节的时限。
     *   range  本幕允许的最大因数（从 5 逐步扩展到 9）
     *   dist   各档位占比，长度必须等于 tiers.length，总和为 1；
     *          整数题数由最大余数法分配。
     */
    levels: [
      { id: 1, n: 10, qTime: 7.0, range: 5, dist: [0.40, 0.40, 0.20, 0.00, 0.00] },
      { id: 2, n: 12, qTime: 6.4, range: 7, dist: [0.20, 0.40, 0.30, 0.10, 0.00] },
      { id: 3, n: 12, qTime: 5.8, range: 9, dist: [0.00, 0.30, 0.40, 0.20, 0.10] },
      { id: 4, n: 15, qTime: 5.1, range: 9, dist: [0.00, 0.20, 0.35, 0.30, 0.15] },
      { id: 5, n: 15, qTime: 4.4, range: 9, dist: [0.00, 0.10, 0.30, 0.35, 0.25] },
      { id: 6, n: 18, qTime: 3.8, range: 9, dist: [0.00, 0.00, 0.25, 0.40, 0.35] },
    ],

    difficulty: {
      /** 口诀顺序 a≤b 的基础系数。第 a 行从 a×a 排到 a×9。 */
      baseByPair: [
        [0.16, 0.18, 0.19, 0.20, 0.17, 0.23, 0.24, 0.25, 0.26], // 1×1 ~ 1×9
        [0.35, 0.40, 0.44, 0.28, 0.52, 0.62, 0.59, 0.63],       // 2×2 ~ 2×9
        [0.42, 0.66, 0.58, 1.05, 1.26, 1.30, 1.12],             // 3×3 ~ 3×9
        [0.49, 0.56, 1.16, 1.38, 1.32, 1.44],                   // 4×4 ~ 4×9
        [0.39, 0.65, 0.84, 0.72, 0.89],                         // 5×5 ~ 5×9
        [0.68, 1.88, 2.02, 2.16],                               // 6×6 ~ 6×9
        [0.74, 2.85, 2.24],                                     // 7×7 ~ 7×9
        [0.67, 2.72],                                           // 8×8 ~ 8×9
        [0.47],                                                 // 9×9
      ],
      reversedMultiplier: 1.08,
      division: {
        startWorld: 3,
        firstShare: 0.20,
        lastShare: 0.50,
        introDist: [0.40, 0.42, 0.18, 0, 0],
        // 每行为同一除数，列按商 1～9 排列。两个方向保留各自的系数。
        baseByDivisor: [
          [0.19, 0.26, 0.28, 0.29, 0.27, 0.33, 0.34, 0.35, 0.36],
          [0.27, 0.48, 0.52, 0.58, 0.50, 0.66, 0.83, 0.77, 0.85],
          [0.29, 0.53, 0.59, 0.77, 0.74, 1.22, 1.52, 1.62, 1.43],
          [0.30, 0.57, 0.82, 0.64, 0.75, 1.45, 1.70, 1.61, 1.78],
          [0.28, 0.45, 0.68, 0.69, 0.57, 0.80, 0.97, 0.88, 1.02],
          [0.34, 0.72, 1.32, 1.40, 0.93, 0.84, 2.19, 2.32, 2.51],
          [0.35, 0.79, 1.48, 1.74, 1.03, 2.26, 0.88, 3.08, 2.58],
          [0.36, 0.86, 1.64, 1.70, 0.92, 2.45, 3.18, 0.85, 3.02],
          [0.37, 0.88, 1.38, 1.83, 1.08, 2.56, 2.66, 3.14, 0.65],
        ],
        tierBounds: [0.40, 0.90, 1.85, 2.75],
      },

      /** 逐题修正范围为基础系数的 0.5~3 倍。速度阈值与评分共用。 */
      adaptive: {
        minAdjustment: -0.5, maxAdjustment: 2,
        wrong: { start: 0.35, step: 0.20, maxStreak: 4 },
        correct: { fast: 0.32, normal: 0.18, slow: 0.10 },
        slow: { minStreak: 2, step: 0.25, maxStreak: 4 },
      },

      /** 某档题量不足时，依次从前后相邻档借题。 */
      borrowDistances: [1, 2],

      /** 下一节第一幕从上一节难度跨度的 70% 起步，保留 30% 的回落。 */
      sectionStep: 0.7,

      /** curve=0 时，各幕使用这个锚点的题目分布。 */
      flatLevelIndex: 2,
    },

    /* ======================================================================
     *  三、计时、连击与作答节奏
     * ====================================================================*/
    timing: {
      /** 按节号指定首幕和末幕的每题硬时限（秒），节内逐幕插值。 */
      sectionLimits: {
        3: { first: 6.05, last: 4.95 },
        4: { first: 5.2, last: 3.95 },
        5: { first: 4.2, last: 3.0 },
        6: { first: 3.3, last: 2.4 },
      },
      // 跨章先放缓节奏，新题型逐节提速。每对数值为一节首幕与末幕的时限。
      worldLimits: {
        2: [[3.95, 3.35], [3.60, 3.10], [3.40, 2.90], [3.20, 2.72], [3.00, 2.55], [2.80, 2.40]],
        3: [[5.25, 4.55], [4.80, 4.04], [4.32, 3.70], [3.95, 3.35], [3.60, 2.95], [3.20, 2.40]],
      },

      /** 题目入场 → 可作答的延迟（入场动画期间不计时、忽略输入） */
      entryMs: 160,

      /** 时间告警 */
      warning: {
        /** 剩余比例 ≤ 该值 → 进度条/数字变红 */
        urgentRatio: 0.12,
        /** 最后多少毫秒开始每秒滴答提示 */
        lastSecondsMs: 1000,
        /** 提示节流间隔（毫秒） */
        tickEveryMs: 1000,
      },

      /** 作答反馈后停留多久再切题（毫秒） */
      feedback: {
        correctNextMs: 320,
        wrongFinishMs: 420,
        timeoutFinishMs: 420,
        /** 系统「减少动态效果」时缩短反馈停留 */
        reduced: {
          correctNextMs: 240,
          wrongFinishMs: 200,
          timeoutFinishMs: 200,
        },
      },
    },

    /* ======================================================================
     *  四、掌握度（正倒序合并的答题统计）
     * ====================================================================*/
    mastery: {
      /** 初始掌握度 0~1 */
      initial: 0.5,
      min: 0,
      max: 1,
      /**
       * 答对时按作答速度加掌握度：
       *   totalTime < fastThresholdMs → +gain.fast   （记得快，大幅加分）
       *   totalTime > slowThresholdMs → +gain.slow   （想太久，少加）
       *   其余                        → +gain.normal
       */
      gain: { fast: 0.25, normal: 0.15, slow: 0.03 },
      fastThresholdMs: 2000,
      slowThresholdMs: 5000,
      /** 答错 / 超时扣的掌握度 */
      wrongLoss: 0.25,
      /** 平均用时 EWMA：旧值 × previousWeight + 本次 × latestWeight（首次直接取本次） */
      avgTime: { previousWeight: 0.7, latestWeight: 0.3 },
    },

    /* ======================================================================
     *  五、评分、星级与奖励
     * ====================================================================*/
    scoring: {
      // 按作答时间升序匹配。失误仍答对，但没有金币。
      grades: {
        perfect: { label: '极致', maxMs: 2200, coins: 12, keepsCombo: true },
        great: { label: '优秀', maxMs: 2800, coins: 9, keepsCombo: true },
        good: { label: '合格', maxMs: 3000, coins: 6, keepsCombo: false },
        normal: { label: '普通', maxMs: 3600, coins: 3, keepsCombo: false },
        miss: { label: '失误', maxMs: Infinity, coins: 0, keepsCombo: false },
      },
      combo: { cap: 5, perfectCap: 3 },
      // 星级只比较答题金币和连击加成，首通和第四星奖励另外入账。
      stars: [
        { stars: 3, coinsPerQuestion: 11 },
        { stars: 2, coinsPerQuestion: 7 },
        { stars: 1, coinsPerQuestion: 0 },
      ],
      coins: { fullPerfectBonus: 30, firstClearBonus: 50 },
    },

    /* ======================================================================
     *  六、解锁与进度
     * ====================================================================*/
    progression: {
      /** 上一幕至少拿到几星才解锁下一幕（1 = 通关过即可） */
      levelUnlockMinStars: 1,
      /**
       * 解锁下一节需要通关本节多少幕。
       * null = 全部幕（等于 levels.length），改数值可做「通关 5 幕即解锁」。
       */
      chapterUnlockClearedLevels: null,
    },

    /* ======================================================================
     *  七、多存档排行榜
     * ====================================================================*/
    leaderboard: {
      /**
       * 分数 = 星星 × star + 拼图 × piece + floor(金币 / coinDivisor)
       * 排序：分数降序 → 创建时间升序（同分先建者靠前）
       */
      weights: { star: 100, piece: 10 },
      coinDivisor: 10,
    },

    /* ======================================================================
     *  八、多存档密码
     * ====================================================================*/
    account: {
      pin: {
        /** PIN 位数 */
        length: 4,
        /** 盐长度（base36 字符数） */
        saltLength: 16,
        /** SHA-256 加盐迭代轮数 */
        hashRounds: 700,
      },
    },
  };

  /* ==========================================================================
   *  二、派生索引与公式（rules）
   * ==========================================================================*/

  const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);

  /** 知识点归一化键：a×b 与 b×a 视为同一个知识点 */
  const pairKey = (a, b) => `${Math.min(a, b)}x${Math.max(a, b)}`;
  const questionKey = (a, b, operation) => `${a}${operation === 'divide' ? 'd' : 'x'}${b}`;

  const sectionTemplates = config.board.chapters;
  config.board.chapters = config.board.worlds.flatMap((world, index) =>
    sectionTemplates.map((section, slot) => ({
      ...section,
      id: index * sectionTemplates.length + slot + 1,
      worldId: world.id,
      name: world.sections?.[slot] ?? section.name,
    })),
  );

  /** 知识点 → 档位 */
  const TIER_OF = new Map();
  config.tiers.forEach((tier) => {
    tier.pairs.forEach(([a, b]) => TIER_OF.set(pairKey(a, b), tier));
  });
  const division = config.difficulty.division;
  const divisionTiers = config.tiers.map(() => []);
  for (let b = config.board.minFactor; b <= config.board.maxFactor; b++) {
    for (let answer = config.board.minFactor; answer <= config.board.maxFactor; answer++) {
      const a = b * answer;
      const base = division.baseByDivisor[b - config.board.minFactor][answer - config.board.minFactor];
      const tier = division.tierBounds.filter(bound => base >= bound).length;
      divisionTiers[tier].push({ a, b, answer, key: questionKey(a, b, 'divide'), tier, operation: 'divide' });
    }
  }

  function adjustmentOf(value) {
    const { minAdjustment, maxAdjustment } = config.difficulty.adaptive;
    return Number.isFinite(value) ? clamp(value, minAdjustment, maxAdjustment) : 0;
  }

  /** 最大余数法分配各档题数。 */
  function allocCounts(n, dist) {
    const raw = dist.map((share) => n * share);
    const counts = raw.map(Math.floor);
    const order = raw.map((value, index) => ({ index, remainder: value - counts[index] }))
      .sort((a, b) => b.remainder - a.remainder);
    const remaining = n - counts.reduce((sum, count) => sum + count, 0);
    for (let i = 0; i < remaining; i++) counts[order[i].index]++;
    return counts;
  }

  function weightedSample(items, weightOf, count) {
    const pool = items.map((item) => ({ item, weight: weightOf(item) }));
    const picked = [];
    while (picked.length < count && pool.length) {
      let roll = Math.random() * pool.reduce((sum, row) => sum + row.weight, 0);
      const index = pool.findIndex(({ weight }) => (roll -= weight) < 0);
      picked.push(pool.splice(index, 1)[0].item);
    }
    return picked;
  }

  function pickByTier(n, dist, pools, inRange, weight) {
    const chosen = new Set();
    const available = (items) => items.filter(item => !chosen.has(item));
    for (const [tier, count] of allocCounts(n, dist).entries()) {
      if (!count) continue;
      const pool = available(pools[tier]);
      for (const distance of config.difficulty.borrowDistances) {
        for (const neighbor of [tier - distance, tier + distance]) {
          if (pool.length < count && pools[neighbor]) pool.push(...available(pools[neighbor]));
        }
      }
      for (const item of weightedSample(pool, weight, count)) chosen.add(item);
    }
    for (const source of [pools, inRange]) {
      const remaining = n - chosen.size;
      if (remaining <= 0) break;
      for (const item of weightedSample(available(source.flat()), weight, remaining)) chosen.add(item);
    }
    return [...chosen];
  }

  // 命中提示位于答案下方，可跨题显示，独立于输入锁和倒计时。
  const hitStyles = {
    miss:    { background: '#704138', ink: '#ffe1be', accent: '#ed8e64', icon: 'clock', sparks: 0, duration: 720 },
    normal:  { background: '#405763', ink: '#e7f1ef', accent: '#88a4b3', icon: 'check', sparks: 0, duration: 650 },
    good:    { background: '#206447', ink: '#e9ffe8', accent: '#66c48b', icon: 'check', sparks: 4, duration: 720 },
    great:   { background: '#00695f', ink: '#ecfffa', accent: '#33e4bb', icon: 'star', sparks: 8, duration: 830 },
    combo:   { background: '#2542a5', ink: '#f2faff', accent: '#56d9ff', icon: 'flame', sparks: 12, duration: 940 },
    perfect: { background: '#ffcf54', ink: '#603108', accent: '#ffaf20', icon: 'star', sparks: 14, duration: 980 },
    blaze:   { background: '#a23314', ink: '#fff5bd', accent: '#ffb527', icon: 'flame', sparks: 20, duration: 1080 },
  };

  // 分档录制升调，保持每一档的余音长度。高连击每逢 5 的倍数落到最高音。
  function chainSound(kind, count) {
    const step = count <= 6 ? count - 1 : count % 5 === 0 ? 5 : 3 + count % 2;
    return step === 1 ? kind : kind + step;
  }

  const rules = {
    /* ── 派生规模（改节/幕/拼图数量时，UI 自动跟着变）────────────────── */
    get maxStars() {
      return rules.regularMaxStars + 1;
    },
    get regularMaxStars() {
      return config.scoring.stars[0].stars;
    },
    get chapterCount() {
      return config.board.chapters.length;
    },
    get levelsPerChapter() {
      return config.levels.length;
    },
    get piecesPerChapter() {
      return config.puzzle.piecesPerChapter;
    },
    get totalPieces() {
      return config.board.chapters.length * config.puzzle.piecesPerChapter;
    },
    /** 全部幕数（节 × 每节幕数） */
    get totalLevels() {
      return config.board.chapters.length * config.levels.length;
    },
    /** 解锁下一节需要通关的幕数（chapterUnlockClearedLevels 为 null 时 = 全部幕） */
    get chapterUnlockClearedLevels() {
      const need = config.progression.chapterUnlockClearedLevels;
      return need == null ? config.levels.length : need;
    },

    /* ── 计时 ─────────────────────────────────────────────────────────── */
    /** 每题时限（毫秒） */
    qLimitMs(level) {
      return Math.round(level.qTime * 1000);
    },
    /** 整幕总时限（毫秒）= 题数 × 每题时限 */
    totalLimitMs(level) {
      return level.n * rules.qLimitMs(level);
    },
    /** 剩余比例是否进入告警区 */
    isUrgent(remainRatio) {
      return remainRatio <= config.timing.warning.urgentRatio;
    },

    /* ── 难度 ─────────────────────────────────────────────────────────── */
    levelForSection(sectionId, levelId) {
      const lastSection = sectionTemplates.length - 1;
      const lastLevel = rules.levelsPerChapter - 1;
      const section = config.board.chapters[clamp((Math.trunc(sectionId) || 1) - 1, 0, rules.chapterCount - 1)];
      const sectionIndex = (section.id - 1) % sectionTemplates.length;
      const levelIndex = clamp((Math.trunc(levelId) || 1) - 1, 0, lastLevel);
      const { sectionStep } = config.difficulty;
      const actProgress = lastLevel ? levelIndex / lastLevel : 0;
      const span = lastSection * sectionStep + 1;
      const progress = (sectionIndex * sectionStep + actProgress) / span;
      const startAnchor = section.worldId === 1 ? 0 : 3;
      const position = startAnchor + (lastLevel - startAnchor) * progress;
      const index = Math.floor(position);
      const lower = config.levels[index];
      const upper = config.levels[Math.min(index + 1, lastLevel)];
      const mix = (a, b) => a + (b - a) * (position - index);
      const chapterLimits = config.timing.worldLimits[section.worldId]?.[sectionIndex];
      const limits = chapterLimits
        ? { first: chapterLimits[0], last: chapterLimits[1] }
        : config.timing.sectionLimits[sectionIndex + 1];
      const qTime = limits
        ? limits.first + (limits.last - limits.first) * actProgress
        : mix(lower.qTime, upper.qTime);

      return {
        id: levelIndex + 1,
        n: Math.round(mix(lower.n, upper.n)),
        qTime: Math.round(qTime * 100) / 100,
        range: Math.round(mix(lower.range, upper.range)),
        dist: lower.dist.map((share, tier) => mix(share, upper.dist[tier])),
        divisionShare: section.worldId >= division.startWorld
          ? division.firstShare + (division.lastShare - division.firstShare) * progress
          : 0,
        divisionProgress: progress,
      };
    },
    pairKey,
    questionKey,
    sectionStart(worldId) {
      return (worldId - 1) * sectionTemplates.length + 1;
    },
    /** 知识点档位（找不到返回 null） */
    tierOf(a, b) {
      return TIER_OF.get(pairKey(a, b)) || null;
    },
    baseDifficulty(a, b, operation) {
      if (operation === 'divide') {
        return division.baseByDivisor[b - config.board.minFactor]?.[a / b - config.board.minFactor] ?? 1;
      }
      const row = Math.min(a, b) - config.board.minFactor;
      const base = config.difficulty.baseByPair[row]?.[Math.abs(a - b)] ?? 1;
      return a > b ? base * config.difficulty.reversedMultiplier : base;
    },
    weightOf(a, b, progress, operation) {
      return rules.baseDifficulty(a, b, operation) * (1 + adjustmentOf(progress?.adjustment));
    },
    /** 旧记录合并了正倒序，两种题型继承同一个起点，后续分别更新。 */
    migrateQuestionDifficulty(mastery) {
      const progress = {};
      for (const tier of config.tiers) {
        for (const [a, b] of tier.pairs) {
          const value = mastery?.[pairKey(a, b)]?.mastery;
          if (!Number.isFinite(value)) continue;
          const { initial, min, max } = config.mastery;
          const adjustment = adjustmentOf(initial - clamp(value, min, max));
          progress[questionKey(a, b)] = { adjustment, wrongStreak: 0, slowStreak: 0 };
          if (a !== b) progress[questionKey(b, a)] = { ...progress[questionKey(a, b)] };
        }
      }
      return progress;
    },
    nextQuestionDifficulty(previous, isCorrect, elapsedMs, limitMs = Infinity) {
      const { wrong, correct, slow } = config.difficulty.adaptive;
      const adjustment = adjustmentOf(previous?.adjustment);
      if (!isCorrect) {
        const wrongStreak = Math.min((previous?.wrongStreak ?? 0) + 1, wrong.maxStreak);
        const increase = wrong.start + (wrongStreak - 1) * wrong.step;
        return { adjustment: adjustmentOf(adjustment + increase), wrongStreak, slowStreak: 0 };
      }

      const { perfect, normal } = config.scoring.grades;
      const slowThreshold = Math.max(perfect.maxMs, Math.min(normal.maxMs, limitMs * 0.88));
      const isSlow = elapsedMs > slowThreshold;
      const slowStreak = isSlow ? Math.min((previous?.slowStreak ?? 0) + 1, slow.maxStreak) : 0;
      const recovery = isSlow ? correct.slow : elapsedMs <= perfect.maxMs ? correct.fast : correct.normal;
      const slowPenalty = slowStreak >= slow.minStreak ? (slowStreak - slow.minStreak + 1) * slow.step : 0;
      return { adjustment: adjustmentOf(adjustment - recovery + slowPenalty), wrongStreak: 0, slowStreak };
    },
    /**
     * curve=0 时使用 flatLevelIndex 锚点的分布，curve=1 时使用实际幕的分布。
     */
    curveDist(level, curve) {
      const c = clamp(typeof curve === 'number' ? curve : config.defaults.settings.curve, 0, 1);
      const flat = config.levels[config.difficulty.flatLevelIndex] || level;
      return level.dist.map((d, i) => d + ((flat.dist[i] ?? d) - d) * (1 - c));
    },

    generateQuestions(level, progress = {}, { curve, focus } = {}) {
      const dist = rules.curveDist(level, curve);
      const divisionCount = Math.round(level.n * (level.divisionShare ?? 0));
      const inRange = config.tiers.map((tier) => tier.pairs.filter(([, b]) => b <= level.range));
      const pools = focus?.length
        ? inRange.map((pairs) => pairs.filter(([a, b]) => focus.includes(a) || focus.includes(b)))
        : inRange;
      const weight = (a, b) => rules.weightOf(a, b, progress[questionKey(a, b)]);
      // 正倒序共享一个知识点的名额，避免两个方向挤掉平方题。
      const pairWeight = ([a, b]) => (weight(a, b) + weight(b, a)) / 2;
      const questions = pickByTier(level.n - divisionCount, dist, pools, inRange, pairWeight).map(([a, b]) => {
        const forward = weight(a, b);
        const reverse = weight(b, a);
        const flip = a !== b && Math.random() * (forward + reverse) >= forward;
        return {
          a: flip ? b : a,
          b: flip ? a : b,
          answer: a * b,
          key: pairKey(a, b),
          tier: rules.tierOf(a, b).id,
          operation: 'multiply',
        };
      });
      if (divisionCount) {
        const divisionInRange = divisionTiers.map(tier => tier.filter(q => q.b <= level.range && q.answer <= level.range));
        const divisionPools = focus?.length
          ? divisionInRange.map(tier => tier.filter(q => focus.includes(q.b) || focus.includes(q.answer)))
          : divisionInRange;
        const stage = level.divisionProgress ?? 0;
        const divisionDist = division.introDist.map((share, i) => share + (dist[i] - share) * stage);
        const divisionWeight = q => rules.weightOf(q.a, q.b, progress[q.key], q.operation);
        questions.push(...pickByTier(divisionCount, divisionDist, divisionPools, divisionInRange, divisionWeight)
          .map(question => ({ ...question })));
      }
      for (let i = questions.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [questions[i], questions[j]] = [questions[j], questions[i]];
      }
      return questions;
    },

    /* ── 评价 ─────────────────────────────────────────────────────────── */
    answerGrade(elapsedMs) {
      for (const [id, grade] of Object.entries(config.scoring.grades)) {
        if (elapsedMs <= grade.maxMs) return id;
      }
      return 'miss';
    },
    startRhythm() {
      return {
        correct: 0, combo: 0, perfectCombo: 0, bestCombo: 0,
        answerCoins: 0, comboCoins: 0, hitCoins: 0, brokeCombo: false,
      };
    },
    rhythmHit(state, id) {
      const grade = id ? config.scoring.grades[id] : null;
      const combo = grade?.keepsCombo ? state.combo + 1 : 0;
      const perfectCombo = id === 'perfect' ? state.perfectCombo + 1 : 0;
      const { cap, perfectCap } = config.scoring.combo;
      const comboCoins = clamp(combo - 1, 0, cap) + clamp(perfectCombo - 1, 0, perfectCap);
      const answerCoins = grade?.coins ?? 0;
      return {
        correct: state.correct + (grade ? 1 : 0),
        combo,
        perfectCombo,
        bestCombo: Math.max(state.bestCombo, combo),
        answerCoins: state.answerCoins + answerCoins,
        comboCoins: state.comboCoins + comboCoins,
        hitCoins: answerCoins + comboCoins,
        brokeCombo: state.combo >= 2 && combo === 0,
      };
    },
    hitFeedback(grade, state) {
      const { combo, perfectCombo, brokeCombo, hitCoins } = state;
      const chained = combo >= 2;
      const kind = perfectCombo >= 2 ? 'blaze' : grade === 'great' && chained ? 'combo' : grade;
      const count = kind === 'blaze' ? perfectCombo : combo;
      const sounds = [];
      let title = config.scoring.grades[grade].label;
      if (kind === 'blaze' || kind === 'combo') {
        title += `连击 ×${count}`;
        sounds.push({ id: chainSound(kind, count), vol: 0.91 });
      } else {
        sounds.push({ id: grade, vol: brokeCombo ? 0.48 : 0.86 });
        if (chained) {
          title += ` · 连击 ×${combo}`;
          sounds.push({ id: chainSound('combo', combo), vol: 0.45 });
        }
      }
      if (brokeCombo) {
        title += ' · 断连';
        sounds.push({ id: 'break', vol: 0.79 });
      }
      return { ...hitStyles[kind], kind, title, sounds, hitCoins };
    },
    starTarget(stars, questionCount) {
      const row = config.scoring.stars.find((row) => row.stars === stars);
      return row ? row.coinsPerQuestion * questionCount : 0;
    },
    scoreAct(state, questionCount, firstClear) {
      const passed = questionCount > 0 && state.correct === questionCount;
      const answerCoins = passed ? state.answerCoins : 0;
      const comboCoins = passed ? state.comboCoins : 0;
      const score = answerCoins + comboCoins;
      const fullPerfect = passed && state.perfectCombo === questionCount;
      const stars = fullPerfect ? rules.maxStars : passed
        ? config.scoring.stars.find((row) => score >= rules.starTarget(row.stars, questionCount)).stars
        : 0;
      const perfectBonus = fullPerfect ? config.scoring.coins.fullPerfectBonus : 0;
      const firstClearBonus = passed && firstClear ? config.scoring.coins.firstClearBonus : 0;
      return {
        stars, score, answerCoins, comboCoins, perfectBonus, firstClearBonus,
        coins: score + perfectBonus + firstClearBonus,
        bestCombo: state.bestCombo,
        threeStarTarget: rules.starTarget(rules.regularMaxStars, questionCount),
      };
    },
    /** 排行榜分数 */
    leaderboardScore(stats = {}) {
      const { stars = 0, pieces = 0, coins = 0 } = stats;
      const { weights, coinDivisor } = config.leaderboard;
      return stars * weights.star + pieces * weights.piece + Math.floor(coins / coinDivisor);
    },

    /* ── 掌握度 ───────────────────────────────────────────────────────── */
    nextMasteryEntry(previous, correct, totalTime) {
      return {
        seen: (previous?.seen ?? 0) + 1,
        correct: (previous?.correct ?? 0) + Number(correct),
        wrong: (previous?.wrong ?? 0) + Number(!correct),
        mastery: rules.nextMastery(previous?.mastery, correct, totalTime),
        avgTime: rules.nextAvgTime(previous?.avgTime ?? 0, totalTime),
      };
    },
    /** 一次作答后的新掌握度（correct=false 时 totalTime 传本题时限即可） */
    nextMastery(current, correct, totalTime) {
      const { initial, min, max, gain, fastThresholdMs, slowThresholdMs, wrongLoss } = config.mastery;
      const m = clamp(
        typeof current === 'number' && isFinite(current) ? current : initial,
        min,
        max,
      );
      if (!correct) return clamp(m - wrongLoss, min, max);
      const delta =
        totalTime < fastThresholdMs ? gain.fast
          : totalTime > slowThresholdMs ? gain.slow
            : gain.normal;
      return clamp(m + delta, min, max);
    },
    /** 平均用时的指数加权更新（首次直接取本次） */
    nextAvgTime(previousAvg, totalTime) {
      const { previousWeight, latestWeight } = config.mastery.avgTime;
      return previousAvg ? previousAvg * previousWeight + totalTime * latestWeight : totalTime;
    },

    /* ── 解锁 ─────────────────────────────────────────────────────────── */
    /** 幕是否解锁（第 1 幕恒解锁；其余看上一幕星级） */
    isLevelUnlocked(levelId, prevStars) {
      return levelId <= 1 || (prevStars || 0) >= config.progression.levelUnlockMinStars;
    },
    /** 节是否解锁（第 1 节恒解锁；其余看上一节通关幕数） */
    isChapterUnlocked(chapterId, clearedLevels) {
      if (chapterId <= 1) return true;
      return (clearedLevels || 0) >= rules.chapterUnlockClearedLevels;
    },
  };

  /* ------------------------------------------------------------------ 冻结
   * 配置是跨端共享的单例，任何客户端都不应改写它（避免一边改了另一边看不到）。
   * 函数与 Map 不入递归，只有普通对象/数组被冻结。
   * ------------------------------------------------------------------ */
  function deepFreeze(value) {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) {
      Object.freeze(value);
      Object.keys(value).forEach((key) => {
        const child = value[key];
        if (child && typeof child === 'object') deepFreeze(child);
      });
    }
    return value;
  }

  return deepFreeze({ config, rules });
});
