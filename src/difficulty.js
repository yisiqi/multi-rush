/* ============================================================================
 *  DIFFICULTY — 难度模型与题目生成
 *
 *  核心思想：九九表 45 个知识点难度差异极大（1×7 与 8×9 差 20 倍以上），
 *  均匀出题会浪费练习机会、也会挫败孩子。所以用「五档难度 + 个人掌握度 + 数值微调」
 *  三因子加权，再做「分层抽样」保证每关难度分布可控。
 * ==========================================================================*/
(function (global) {
  'use strict';

  /* ------------------------------------------------------------------
   *  五档难度表（a ≤ b，a,b ∈ [1,9]，共 45 个知识点）
   *
   *  T0 极简  0.15  ×1 恒等 / ×10 补零 / ×5 尾数 0|5 —— 规则题，不需记忆
   *  T1 简单  0.45  平方数锚点（7×7 8×8 9×9 6×6）—— 靠韵律就能记住，重复收益低
   *  T2 中等  1.00  需要真正记忆但不混淆
   *  T3 较难  1.80  相邻数相乘，易串味
   *  T4 最难  2.60  7×8 8×9 —— 全班错误率最高的两道
   * ------------------------------------------------------------------ */
  const TIERS = [
    {
      id: 0, name: '极简', weight: 0.15, color: '#64748b',
      pairs: [[1,1],[1,2],[1,3],[1,4],[1,5],[1,6],[1,7],[1,8],[1,9],[2,5]],
    },
    {
      id: 1, name: '简单', weight: 0.45, color: '#4dd0e1',
      pairs: [[2,2],[2,3],[2,4],[2,6],[2,7],[2,8],[2,9],[3,3],[3,4],[3,5],
              [4,4],[4,5],[5,5],[5,6],[5,8],[6,6],[7,7],[8,8],[9,9]],
    },
    {
      id: 2, name: '中等', weight: 1.00, color: '#a78bfa',
      pairs: [[3,6],[3,7],[3,8],[3,9],[4,6],[4,7],[4,8],[4,9],[5,7],[5,9]],
    },
    {
      id: 3, name: '较难', weight: 1.80, color: '#ff9f43',
      pairs: [[6,7],[6,8],[6,9],[7,9]],
    },
    {
      id: 4, name: '最难', weight: 2.60, color: '#fb7185',
      pairs: [[7,8],[8,9]],
    },
  ];

  /* 知识点 → 档位 反查表 */
  const TIER_OF = new Map();
  TIERS.forEach((t) => t.pairs.forEach(([a, b]) => TIER_OF.set(`${a}x${b}`, t)));

  /* 合法答案集合（1~9 表，36 个），用于自动提交判定 */
  const ANSWERS = (() => {
    const s = new Set();
    for (let a = 1; a <= 9; a++) for (let b = 1; b <= 9; b++) s.add(a * b);
    return [...s].sort((x, y) => x - y);
  })();

  /* 前缀表：某串是否可能是某个答案的前缀 */
  const PREFIX = new Set();
  ANSWERS.forEach((n) => {
    const s = String(n);
    for (let i = 1; i <= s.length; i++) PREFIX.add(s.slice(0, i));
  });

  /* ------------------------------------------------------------------
   *  关卡配置（每章 6 关）
   *
   *  qTime = 每道题的独立时限（秒）。倒计时归零 → 该题判「未回答」。
   *          比原来的"均速"留了 15~20% 余量，专门给"打两位数字 + 按确认"。
   *  dist  = 各难度档位的占比，题数由 n 分配。
   * ------------------------------------------------------------------ */
  const LEVELS = [
    { id: 1, n: 10, qTime: 7.0, range: 5, dist: [0.40, 0.40, 0.20, 0.00, 0.00] },
    { id: 2, n: 12, qTime: 6.5, range: 7, dist: [0.20, 0.40, 0.30, 0.10, 0.00] },
    { id: 3, n: 12, qTime: 5.5, range: 9, dist: [0.00, 0.30, 0.40, 0.20, 0.10] },
    { id: 4, n: 15, qTime: 4.5, range: 9, dist: [0.00, 0.20, 0.35, 0.30, 0.15] },
    { id: 5, n: 15, qTime: 4.0, range: 9, dist: [0.00, 0.10, 0.30, 0.35, 0.25] },
    { id: 6, n: 18, qTime: 3.5, range: 9, dist: [0.00, 0.00, 0.25, 0.40, 0.35] },
  ];

  /* 章节主题 */
  const CHAPTERS = [
    { id: 1, name: '星空罗盘', emoji: '🧭', slug: '01-compass', c1: '#2b2a7a', c2: '#8b5cf6', poem: '北极星下，指针指向归途' },
    { id: 2, name: '深海宝箱', emoji: '💎', slug: '02-ocean', c1: '#0b4f5e', c2: '#22d3ee', poem: '沉船之底，锁孔藏着潮声' },
    { id: 3, name: '沙漠金字塔', emoji: '🔺', slug: '03-pyramid', c1: '#6b3a10', c2: '#fbbf24', poem: '黄沙之下，法老数着星辰' },
    { id: 4, name: '丛林图腾', emoji: '🗿', slug: '04-jungle', c1: '#14432c', c2: '#4ade80', poem: '藤蔓缠绕，古老的低语' },
    { id: 5, name: '火山熔炉', emoji: '🌋', slug: '05-volcano', c1: '#5c1010', c2: '#fb7185', poem: '烈焰之中，锻造者未眠' },
    { id: 6, name: '极地冰川', emoji: '❄️', slug: '06-glacier', c1: '#123a5c', c2: '#7dd3fc', poem: '极光尽头，时间被冻结' },
  ];

  /* ================================================================ 工具 */
  const rnd = (a, b) => a + Math.random() * (b - a);

  /** 加权无放回抽样 */
  function weightedSample(items, weights, k) {
    const pool = items.map((it, i) => ({ it, w: weights[i] }));
    const out = [];
    for (let n = 0; n < k && pool.length; n++) {
      let total = 0;
      for (const p of pool) total += p.w;
      if (total <= 0) break;
      let r = Math.random() * total;
      let idx = 0;
      for (let i = 0; i < pool.length; i++) {
        r -= pool[i].w;
        if (r <= 0) { idx = i; break; }
      }
      out.push(pool[idx].it);
      pool.splice(idx, 1);
    }
    return out;
  }

  /** 最大余数法分配整数 */
  function allocCounts(n, dist) {
    const raw = dist.map((d) => d * n);
    const base = raw.map(Math.floor);
    let rest = n - base.reduce((a, b) => a + b, 0);
    const order = raw
      .map((v, i) => ({ i, frac: v - Math.floor(v) }))
      .sort((a, b) => b.frac - a.frac);
    for (let k = 0; k < rest; k++) base[order[k % order.length].i]++;
    return base;
  }

  /* ================================================================ 生成器 */
  const Difficulty = {
    TIERS, LEVELS, CHAPTERS, ANSWERS, TIER_OF,

    /** 某知识点是否可能是某输入的前缀（自动提交用） */
    isPrefix(s) { return PREFIX.has(s); },

    /** 档位权重 */
    tierWeight(a, b) {
      const t = TIER_OF.get(`${Math.min(a, b)}x${Math.max(a, b)}`);
      return t ? t.weight : 1;
    },

    /** 个人掌握度修正：从没错过 1.0，错一半 2.0，一直错 3.0 */
    personalFactor(a, b, mastery) {
      const m = mastery ? (mastery.mastery ?? 0.5) : 0.5;
      return 1 + 2 * (1 - m);
    },

    /** 数值微调：数越大越难 */
    magnitudeFactor(a, b) {
      return 0.85 + (0.3 * (a * b)) / 81;
    },

    /** 综合权重 */
    weight(a, b, mastery) {
      return this.tierWeight(a, b) * this.personalFactor(a, b, mastery) * this.magnitudeFactor(a, b);
    },

    /**
     * 生成一关的题目
     * @param {object} level   LEVELS 中的一项
     * @param {object} mastery 掌握度表 { "7x8": {mastery:0.3,...} }
     * @param {object} [opt]   { curve: 0~1 难度曲线, focus: [6,7,8] 专项 }
     */
    generate(level, mastery = {}, opt = {}) {
      const { curve = 1, focus = null } = opt;

      // 难度曲线：curve=0 时所有关都按第 3 关的分布（平缓）
      const flatDist = LEVELS[2].dist;
      const dist = level.dist.map((d, i) => d + (flatDist[i] - d) * (1 - curve));

      const counts = allocCounts(level.n, dist);

      // 可用知识点池（受 range 与 focus 限制）
      const pools = TIERS.map((t) =>
        t.pairs.filter(([a, b]) => {
          if (b > level.range) return false;
          if (focus && focus.length && !focus.includes(a) && !focus.includes(b)) return false;
          return true;
        })
      );

      const chosen = [];
      const used = new Set();

      // 1) 按档位分配数量抽样
      for (let ti = 0; ti < TIERS.length; ti++) {
        let need = counts[ti];
        if (need <= 0) continue;

        let pool = pools[ti].filter(([a, b]) => !used.has(`${a}x${b}`));
        // 该档位不够 → 从相邻档位借
        let borrow = 0;
        while (pool.length < need && borrow < 5) {
          borrow++;
          for (const d of [ti - 1, ti + 1, ti - 2, ti + 2]) {
            if (d < 0 || d >= TIERS.length) continue;
            const extra = pools[d].filter(([a, b]) => !used.has(`${a}x${b}`) && !pool.includes([a, b]));
            pool = pool.concat(extra);
            if (pool.length >= need) break;
          }
        }
        if (!pool.length) continue;

        const weights = pool.map(([a, b]) => this.weight(a, b, mastery[`${a}x${b}`]));
        const picked = weightedSample(pool, weights, Math.min(need, pool.length));
        picked.forEach(([a, b]) => {
          used.add(`${a}x${b}`);
          chosen.push({ a, b, tier: ti });
        });
      }

      // 2) 补齐（极端情况下档位池不够）
      if (chosen.length < level.n) {
        const all = [];
        for (let a = 1; a <= 9; a++) for (let b = a; b <= 9; b++) {
          if (b > level.range) continue;
          if (used.has(`${a}x${b}`)) continue;
          all.push([a, b]);
        }
        const weights = all.map(([a, b]) => this.weight(a, b, mastery[`${a}x${b}`]));
        const picked = weightedSample(all, weights, level.n - chosen.length);
        picked.forEach(([a, b]) => chosen.push({ a, b, tier: TIERS.indexOf(TIER_OF.get(`${a}x${b}`)) }));
      }

      // 3) 打乱顺序 + 随机交换乘数顺序（7×8 或 8×7）
      for (let i = chosen.length - 1; i > 0; i--) {
        const j = (Math.random() * (i + 1)) | 0;
        [chosen[i], chosen[j]] = [chosen[j], chosen[i]];
      }

      return chosen.map(({ a, b, tier }) => {
        const flip = Math.random() < 0.5;
        return {
          a: flip ? b : a,
          b: flip ? a : b,
          answer: a * b,
          key: `${Math.min(a, b)}x${Math.max(a, b)}`,
          tier,
        };
      });
    },

    /** 星级判定：基于全部题目剩余时间总和 / 总时限 */
    stars(remainRatio) {
      if (remainRatio >= 0.35) return 3;
      if (remainRatio >= 0.18) return 2;
      return 1;
    },

    /** 整关总时限（秒） */
    totalTime(level) { return level.n * level.qTime; },
  };

  global.Difficulty = Difficulty;
})(window);
