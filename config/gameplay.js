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
      schema: 1,
      /** 最近一次调参日期（YYYY-MM-DD） */
      updatedAt: '2026-12-12',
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
        /** 难度曲线 0~1：0 = 六幕几乎一样平缓，1 = 完整爬坡 */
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
       * 六节藏宝群岛（当前 1 章「藏宝群岛」下的 6 节；字段名 chapters 为历史命名）。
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
     * weight 只是「先验权重」，最终抽题权重还要乘个人掌握度与数值微调，
     * 见 rules.weightOf()。
     *
     *   T0 极简 ×1 恒等 / ×5 规则题        —— 不需记忆
     *   T1 简单 平方数锚点 / ×2 翻倍       —— 靠韵律就能记住，重复收益低
     *   T2 中等 需要真正记忆但不混淆
     *   T3 较难 相邻数相乘，易串味
     *   T4 最难 7×8 / 8×9                  —— 全班错误率最高
     */
    tiers: [
      {
        id: 0, name: '极简', weight: 0.15,
        pairs: [[1, 1], [1, 2], [1, 3], [1, 4], [1, 5], [1, 6], [1, 7], [1, 8], [1, 9], [2, 5]],
      },
      {
        id: 1, name: '简单', weight: 0.45,
        pairs: [[2, 2], [2, 3], [2, 4], [2, 6], [2, 7], [2, 8], [2, 9], [3, 3], [3, 4], [3, 5],
                [4, 4], [4, 5], [5, 5], [5, 6], [5, 8], [6, 6], [7, 7], [8, 8], [9, 9]],
      },
      {
        id: 2, name: '中等', weight: 1.00,
        pairs: [[3, 6], [3, 7], [3, 8], [3, 9], [4, 6], [4, 7], [4, 8], [4, 9], [5, 7], [5, 9]],
      },
      {
        id: 3, name: '较难', weight: 1.80,
        pairs: [[6, 7], [6, 8], [6, 9], [7, 9]],
      },
      {
        id: 4, name: '最难', weight: 2.60,
        pairs: [[7, 8], [8, 9]],
      },
    ],

    /**
     * 每节 6 幕（字段名 levels 为历史命名，语义是「幕」）。
     * 题数 n 决定整幕时长（n × qTime），dist 决定题目难度分布。
     *
     *   qTime  每题独立时限（秒）。倒计时归零 → 该题判「未回答」。
     *   range  本题允许的最大因数（前两幕收窄到 5 / 7，先建立信心）
     *   dist   各档位占比，长度必须等于 tiers.length，总和为 1；
     *          整数题数由最大余数法分配（rules 之外的 allocCounts）。
     */
    levels: [
      { id: 1, n: 10, qTime: 7.0, range: 5, dist: [0.40, 0.40, 0.20, 0.00, 0.00] },
      { id: 2, n: 12, qTime: 6.5, range: 7, dist: [0.20, 0.40, 0.30, 0.10, 0.00] },
      { id: 3, n: 12, qTime: 5.5, range: 9, dist: [0.00, 0.30, 0.40, 0.20, 0.10] },
      { id: 4, n: 15, qTime: 4.5, range: 9, dist: [0.00, 0.20, 0.35, 0.30, 0.15] },
      { id: 5, n: 15, qTime: 4.0, range: 9, dist: [0.00, 0.10, 0.30, 0.35, 0.25] },
      { id: 6, n: 18, qTime: 3.5, range: 9, dist: [0.00, 0.00, 0.25, 0.40, 0.35] },
    ],

    /* ── 出题权重的三个因子 ──────────────────────────────────────────── */
    difficulty: {
      /** 没见过的知识点初始掌握度（0~1） */
      defaultMastery: 0.5,
      /** 查不到知识点档位时的兜底先验权重 */
      fallbackTierWeight: 1,

      /**
       * 个人掌握度修正：personalFactor = base + span × (1 − mastery)
       *   mastery 1.0（从没错过）→ 1.0 倍
       *   mastery 0.5（错一半）  → 2.0 倍
       *   mastery 0.0（一直错）  → 3.0 倍
       */
      personal: { base: 1, span: 2 },

      /**
       * 数值微调：magnitudeFactor = base + span × (a×b) / maxFactor²
       *   乘积越小越降权、越大越升权，范围约 0.85 ~ 1.15
       */
      magnitude: { base: 0.85, span: 0.3 },

      /** 某档位可用知识点不够时，从相邻档位借题的搜索深度与距离 */
      borrow: { depth: 5, distances: [1, 2] },

      /** 难度曲线 curve=0 时，所有幕都向这个下标的幕看齐（第 3 幕 = 最平缓的中段） */
      flatLevelIndex: 2,
    },

    /* ======================================================================
     *  三、计时、连击与作答节奏
     * ====================================================================*/
    timing: {
      /** 题目入场 → 可作答的延迟（入场动画期间不计时、忽略输入） */
      entryMs: 300,
      /** 作答时间 ≤ 本题时限 × 该比例 → 判「极速答对」，触发额外音效 */
      fastAnswerRatio: 0.45,

      /** 连击窗口：答对后重置，随时间衰减，衰减完断连击 */
      combo: {
        /** 答对后满血窗口（毫秒） */
        windowMs: 10000,
        /** 连击数 ≥ 该值才显示连击 UI / 播连击音 */
        minDisplay: 2,
        /** 衰减公式：drainFactor = (drainCap − min(combo, drainCap)) / drainDivisor */
        drainCap: 7,
        drainDivisor: 6,
        /** 原生版用定时器衰减，这里的步长（毫秒）；Web 版用每帧 dt 计算 */
        decayTickMs: 250,
      },

      /** 时间告警 */
      warning: {
        /** 剩余比例 ≤ 该值 → 进度条/数字变红 */
        urgentRatio: 0.35,
        /** 最后多少毫秒开始每秒滴答提示 */
        lastSecondsMs: 3000,
        /** 提示节流间隔（毫秒） */
        tickEveryMs: 1000,
      },

      /** 作答反馈后停留多久再切题（毫秒） */
      feedback: {
        correctNextMs: 420,
        wrongFinishMs: 1250,
        timeoutFinishMs: 1400,
        /** 系统「减少动态效果」时缩短反馈停留 */
        reduced: {
          correctNextMs: 60,
          wrongFinishMs: 200,
          timeoutFinishMs: 200,
        },
      },
    },

    /* ======================================================================
     *  四、掌握度（自适应出题的数据基础）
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
      /**
       * 星级表：按「全部题目剩余时间总和 / 总时限」的剩余比例判定。
       * 从高到低匹配；必须包含兜底行（minRemainRatio: 0，通常 1 星）。
       * 3 星同时是「完美加成」的触发条件。
       */
      stars: [
        { stars: 3, minRemainRatio: 0.35 },
        { stars: 2, minRemainRatio: 0.18 },
        { stars: 1, minRemainRatio: 0 },
      ],

      /**
       * 时间金币：floor(剩余总毫秒 / remainBlockMs) × perBlock
       *         + 3 星加成 perfectBonus
       *         + 首次通关加成 firstClearBonus
       * 只有通关才发金币；失败为 0。
       */
      coins: {
        remainBlockMs: 5000,
        perBlock: 10,
        perfectBonus: 20,
        firstClearBonus: 50,
      },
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

  /** 知识点 → 档位 */
  const TIER_OF = new Map();
  config.tiers.forEach((tier) => {
    tier.pairs.forEach(([a, b]) => TIER_OF.set(pairKey(a, b), tier));
  });

  const rules = {
    /* ── 派生规模（改节/幕/拼图数量时，UI 自动跟着变）────────────────── */
    get maxStars() {
      return config.scoring.stars.reduce((max, row) => Math.max(max, row.stars), 0);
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
    /** 是否极速答对 */
    isFastAnswer(totalTimeMs, limitMs) {
      return totalTimeMs <= limitMs * config.timing.fastAnswerRatio;
    },
    /** 剩余比例是否进入告警区 */
    isUrgent(remainRatio) {
      return remainRatio <= config.timing.warning.urgentRatio;
    },
    /** 连击窗口衰减系数：越连越宽容 */
    comboDrainFactor(combo) {
      const { drainCap, drainDivisor } = config.timing.combo;
      return (drainCap - Math.min(combo, drainCap)) / drainDivisor;
    },

    /* ── 难度 ─────────────────────────────────────────────────────────── */
    pairKey,
    /** 知识点档位（找不到返回 null） */
    tierOf(a, b) {
      return TIER_OF.get(pairKey(a, b)) || null;
    },
    /** 档位先验权重 */
    tierWeight(a, b) {
      const tier = rules.tierOf(a, b);
      return tier ? tier.weight : config.difficulty.fallbackTierWeight;
    },
    /** 个人掌握度修正（入参是 0~1 的掌握度数值，不是 mastery 条目） */
    personalFactor(masteryValue) {
      const m = typeof masteryValue === 'number' && isFinite(masteryValue)
        ? clamp(masteryValue, config.mastery.min, config.mastery.max)
        : config.difficulty.defaultMastery;
      const { base, span } = config.difficulty.personal;
      return base + span * (1 - m);
    },
    /** 数值微调：乘积越大越难 */
    magnitudeFactor(a, b) {
      const { base, span } = config.difficulty.magnitude;
      const max = config.board.maxFactor;
      return base + (span * (a * b)) / (max * max);
    },
    /** 综合权重 = 档位 × 掌握度 × 数值 */
    weightOf(a, b, masteryValue) {
      return rules.tierWeight(a, b) * rules.personalFactor(masteryValue) * rules.magnitudeFactor(a, b);
    },
    /**
     * 难度曲线插值：curve=0 时全部幕向 flatLevelIndex 那一幕的分布看齐，
     * curve=1 时保持幕自身分布。
     */
    curveDist(level, curve) {
      const c = clamp(typeof curve === 'number' ? curve : config.defaults.settings.curve, 0, 1);
      const flat = config.levels[config.difficulty.flatLevelIndex] || level;
      return level.dist.map((d, i) => d + ((flat.dist[i] ?? d) - d) * (1 - c));
    },

    /* ── 评价 ─────────────────────────────────────────────────────────── */
    /** 星级：剩余时间比例 → 星级（0 表示未通过，由调用方保证只有通关才调用） */
    starsFor(remainRatio) {
      const ratio = typeof remainRatio === 'number' && isFinite(remainRatio) ? remainRatio : 0;
      for (const row of config.scoring.stars) {
        if (ratio >= row.minRemainRatio) return row.stars;
      }
      return 0;
    },
    /** 通关金币：剩余时间 + 完美加成 + 首通加成 */
    coinsFor(totalRemainMs, stars, firstClear) {
      const { remainBlockMs, perBlock, perfectBonus, firstClearBonus } = config.scoring.coins;
      const blocks = Math.floor(Math.max(0, totalRemainMs) / remainBlockMs);
      const perfect = stars >= rules.maxStars;
      return blocks * perBlock + (perfect ? perfectBonus : 0) + (firstClear ? firstClearBonus : 0);
    },
    /** 排行榜分数 */
    leaderboardScore(stats = {}) {
      const { stars = 0, pieces = 0, coins = 0 } = stats;
      const { weights, coinDivisor } = config.leaderboard;
      return stars * weights.star + pieces * weights.piece + Math.floor(coins / coinDivisor);
    },

    /* ── 掌握度 ───────────────────────────────────────────────────────── */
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
