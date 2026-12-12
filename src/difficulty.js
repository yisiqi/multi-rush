/* ============================================================================
 *  DIFFICULTY — 难度模型与题目生成
 *
 *  核心思想：九九表 45 个知识点难度差异极大（1×7 与 8×9 差 20 倍以上），
 *  均匀出题会浪费练习机会、也会挫败孩子。所以用「五档难度 + 个人掌握度 + 数值微调」
 *  三因子加权，再做「分层抽样」保证每关难度分布可控。
 *
 *  数值与公式统一来自 config/gameplay.js（window.Gameplay.config / .rules），
 *  Web 版与原生版共享同一份；本文件只保留出题算法本身。
 * ==========================================================================*/
(function (global) {
  'use strict';

  const GAMEPLAY = global.Gameplay;
  const G = GAMEPLAY.config;
  const R = GAMEPLAY.rules;

  /* ------------------------------------------------------------------
   *  五档难度表（a ≤ b，a,b ∈ [minFactor, maxFactor]，共 45 个知识点）
   *
   *  T0 极简 ×1 恒等 / ×5 规则题 —— 规则题，不需记忆
   *  T1 简单 平方数锚点 / ×2 翻倍 —— 靠韵律就能记住，重复收益低
   *  T2 中等 需要真正记忆但不混淆
   *  T3 较难 相邻数相乘，易串味
   *  T4 最难 7×8 / 8×9 —— 全班错误率最高的两道
   * ------------------------------------------------------------------ */
  const TIERS = G.tiers;

  /* 知识点 → 档位 反查表（配置里的 pairs 已按 a ≤ b 给出） */
  const TIER_OF = new Map();
  TIERS.forEach((t) => t.pairs.forEach(([a, b]) => TIER_OF.set(`${a}x${b}`, t)));

  /* 合法答案集合（默认 1~9 表，36 个），用于自动提交判定 */
  const ANSWERS = (() => {
    const s = new Set();
    for (let a = G.board.minFactor; a <= G.board.maxFactor; a++)
      for (let b = G.board.minFactor; b <= G.board.maxFactor; b++) s.add(a * b);
    return [...s].sort((x, y) => x - y);
  })();

  /* 前缀表：某串是否可能是某个答案的前缀 */
  const PREFIX = new Set();
  ANSWERS.forEach((n) => {
    const s = String(n);
    for (let i = 1; i <= s.length; i++) PREFIX.add(s.slice(0, i));
  });

  /* ------------------------------------------------------------------
   *  关卡配置（每章 6 关，来自 config.levels）
   *
   *  qTime = 每道题的独立时限（秒）。倒计时归零 → 该题判「未回答」。
   *  dist  = 各难度档位的占比，题数由 n 分配。
   * ------------------------------------------------------------------ */
  const LEVELS = G.levels;

  /* 章节主题（来自 config.board.chapters） */
  const CHAPTERS = G.board.chapters;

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

    /** 档位先验权重（委托 rules，查不到 → fallbackTierWeight） */
    tierWeight(a, b) { return R.tierWeight(a, b); },

    /**
     * 个人掌握度修正：从没错过 1.0，错一半 2.0，一直错 3.0。
     * 签名保持 (a, b, masteryEntry) 不变，内部取 entry.mastery 交给 rules。
     */
    personalFactor(a, b, mastery) {
      const m = mastery?.mastery;
      return R.personalFactor(m);
    },

    /** 数值微调：数越大越难（委托 rules） */
    magnitudeFactor(a, b) { return R.magnitudeFactor(a, b); },

    /** 综合权重（委托 rules.weightOf） */
    weight(a, b, mastery) {
      const m = mastery?.mastery;
      return R.weightOf(a, b, m);
    },

    /**
     * 生成一关的题目
     * @param {object} level   LEVELS 中的一项
     * @param {object} mastery 掌握度表 { "7x8": {mastery:0.3,...} }
     * @param {object} [opt]   { curve: 0~1 难度曲线, focus: [6,7,8] 专项 }
     */
    generate(level, mastery = {}, opt = {}) {
      const { curve = G.defaults.settings.curve, focus = null } = opt;

      // 难度曲线：curve=0 时所有关都按 flatLevelIndex 那关的分布（平缓）
      const dist = R.curveDist(level, curve);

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
        // 该档位不够 → 从相邻档位借（深度与距离来自配置）
        let borrow = 0;
        const { depth, distances } = G.difficulty.borrow;
        while (pool.length < need && borrow < depth) {
          borrow++;
          for (const distance of distances) {
            for (const d of [ti - distance, ti + distance]) {
              if (d < 0 || d >= TIERS.length) continue;
              const extra = pools[d].filter(([a, b]) => !used.has(`${a}x${b}`) && !pool.includes([a, b]));
              pool = pool.concat(extra);
              if (pool.length >= need) break;
            }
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
        for (let a = G.board.minFactor; a <= G.board.maxFactor; a++) {
          for (let b = a; b <= G.board.maxFactor; b++) {
            if (b > level.range) continue;
            if (used.has(`${a}x${b}`)) continue;
            all.push([a, b]);
          }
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

    /** 星级判定：基于全部题目剩余时间总和 / 总时限（委托 rules） */
    stars(remainRatio) { return R.starsFor(remainRatio); },

    /** 整关总时限（秒） */
    totalTime(level) { return R.totalLimitMs(level) / 1000; },
  };

  global.Difficulty = Difficulty;
})(window);
