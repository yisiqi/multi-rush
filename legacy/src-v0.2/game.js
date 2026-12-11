/* ============================================================================
 *  GAME — 乘法竞速赛 主逻辑
 *
 *  输入模型（v0.2 简化版）
 *  ---------------------------------------------------------------------------
 *    每题有独立时限 qTime 秒。
 *
 *      时限内：数字键随意输入、退格随意改 —— 系统不做任何判断、不自动提交
 *      按 ✓ / Enter：提交当前输入 → 判对错
 *      倒计时归零：判「未回答」→ 等同于答错（严格模式下本关失败）
 *
 *    ⚠️ 没有前缀推断、没有超时提交、没有任何"系统替玩家决定"的逻辑。
 *       时间压力只由每题倒计时负责；输入完成只由玩家的确认动作表达。
 * ==========================================================================*/
(function () {
  'use strict';

  /** 连击窗口（ms）。连击越高，递减越慢：drain = dt·(7−combo)/6 */
  const COMBO_WINDOW = 10000;

  /** 极速判定：作答时间 ≤ 本题时限的这个比例 */
  const FAST_RATIO = 0.45;

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  /** 每题倒计时显示：6.42 */
  const fmtQ = (ms) => (Math.max(0, ms) / 1000).toFixed(2);
  /** 整关用时显示：38.42s */
  const fmtS = (ms) => (Math.max(0, ms) / 1000).toFixed(2) + 's';

  /* ══════════════════════════════════════════════════════════════════
   *  存档
   * ══════════════════════════════════════════════════════════════════ */
  const Save = {
    KEY: 'multirush.save.v1',
    data: null,

    defaults() {
      return {
        version: 1,
        chapters: {},
        mastery: {},
        coins: 0,
        settings: { sound: true, curve: 1 },
        history: [],
      };
    },

    load() {
      try {
        const raw = localStorage.getItem(this.KEY);
        this.data = raw ? { ...this.defaults(), ...JSON.parse(raw) } : this.defaults();
      } catch { this.data = this.defaults(); }
      return this.data;
    },

    save() {
      try { localStorage.setItem(this.KEY, JSON.stringify(this.data)); } catch {}
    },

    levelResult(ch, lv) { return this.data.chapters[ch]?.[lv] || null; },
    setLevelResult(ch, lv, r) {
      (this.data.chapters[ch] ||= {})[lv] = r;
      this.save();
    },

    chapterCleared(ch) {
      const c = this.data.chapters[ch] || {};
      return Object.values(c).filter((r) => r.stars > 0).length;
    },
    chapterStars(ch) {
      const c = this.data.chapters[ch] || {};
      return Object.values(c).reduce((s, r) => s + (r.stars || 0), 0);
    },
    totalPieces() {
      return Object.values(this.data.chapters).reduce(
        (s, c) => s + Object.values(c).filter((r) => r.stars > 0).length, 0);
    },
    totalStars() {
      return Object.values(this.data.chapters).reduce(
        (s, c) => s + Object.values(c).reduce((x, r) => x + (r.stars || 0), 0), 0);
    },

    chapterUnlocked(ch) {
      if (ch === 1) return true;
      return this.chapterCleared(ch - 1) >= 6;
    },
    levelUnlocked(ch, lv) {
      if (lv === 1) return true;
      return (this.levelResult(ch, lv - 1)?.stars || 0) > 0;
    },

    mastery(key) {
      return this.data.mastery[key] || { seen: 0, correct: 0, wrong: 0, avgTime: 0, mastery: 0.5 };
    },
    updateMastery(key, correct, totalTime) {
      const m = this.mastery(key);
      m.seen++;
      if (correct) {
        m.correct++;
        m.mastery = Math.min(1, m.mastery + (totalTime < 2000 ? 0.25 : totalTime > 5000 ? 0.03 : 0.15));
      } else {
        m.wrong++;
        m.mastery = Math.max(0, m.mastery - 0.25);
      }
      m.avgTime = m.avgTime ? m.avgTime * 0.7 + totalTime * 0.3 : totalTime;
      this.data.mastery[key] = m;
      this.save();
    },
  };

  /* ══════════════════════════════════════════════════════════════════
   *  激励系统
   * ══════════════════════════════════════════════════════════════════ */
  const stage = $('#stage');
  const flashEl = $('#flash');
  const toastEl = $('#toast');

  const Juice = {
    tap() { SFX.play(SFX.ID.KEY, { vol: 0.22, throttle: 28 }); },
    btn() { SFX.play(SFX.ID.TAP, { vol: 0.35, throttle: 60 }); },

    /* ---------- 答对 ---------- */
    correct(boxEl, combo, fast) {
      const p = FX.toLocal(boxEl);
      const gold = ['#ffd970', '#fff6cc', '#ff9f43'];
      const green = ['#4ade80', '#a7f3d0', '#22c55e'];

      boxEl.classList.add('correct');
      boxEl.classList.remove('squash');
      void boxEl.offsetWidth;
      boxEl.classList.add('squash');

      FX.burst(p.x, p.y, {
        count: fast ? 34 : 22,
        colors: fast ? [...gold, ...green] : [...green, ...gold],
        speed: [140, fast ? 460 : 360],
        gravity: 620, size: [1.8, 4.8], life: [0.42, 0.95],
        shape: 'circle', glow: true,
      });

      FX.ring(p.x, p.y, {
        r0: 26, r1: fast ? 180 : 140, life: 0.55,
        color: fast ? '#ffd970' : '#4ade80', width: 4, alpha: 0.95,
      });

      FX.beam(p.x, p.y, {
        count: fast ? 12 : 8, r0: 30, r1: 90, len: 46,
        life: 0.42, color: '#fff6cc', width: 2.6, alpha: 0.85,
      });

      stage.animate(
        [{ transform: 'scale(1)' }, { transform: 'scale(1.012)' }, { transform: 'scale(1)' }],
        { duration: 190, easing: 'ease-out' }
      );

      SFX.play(SFX.ID.CORRECT, { vol: 0.58 });

      if (fast) {
        FX.text(p.x, p.y + 74, '极速！', {
          size: 24, color: '#ffd970', life: 0.95, vy: -46, g: -30, glow: true,
        });
        SFX.play(SFX.ID.PERFECT, { vol: 0.5 });
        FX.flash(flashEl, 'radial-gradient(circle at 50% 45%,rgba(255,215,110,.5),transparent 62%)', 380);
      }
    },

    /* ---------- 答错 ---------- */
    wrong(boxEl, correctAnswer) {
      const p = FX.toLocal(boxEl);

      boxEl.classList.add('wrong');
      FX.shake(stage, 13, 430);

      FX.burst(p.x, p.y, {
        count: 26, colors: ['#fb7185', '#f43f5e', '#fda4af'],
        speed: [80, 300], gravity: 1100, size: [1.6, 4.2],
        life: [0.5, 1.0], shape: 'square', glow: true,
      });

      const ghost = $('#answerGhost');
      ghost.textContent = correctAnswer;
      ghost.style.opacity = '0';
      ghost.animate(
        [
          { transform: 'translateY(-46px) scale(1.5)', opacity: 0 },
          { transform: 'translateY(0) scale(1)', opacity: 1 },
        ],
        { duration: 320, easing: 'cubic-bezier(.34,1.56,.64,1)', fill: 'forwards' }
      );

      SFX.play(SFX.ID.WRONG, { vol: 0.72 });
      setTimeout(() => SFX.play(SFX.ID.THUD, { vol: 0.5 }), 70);
    },

    /* ---------- 超时（未回答） ---------- */
    timeout(correctAnswer) {
      const box = $('#answerbox');
      const p = FX.toLocal(box);

      box.classList.add('timeout');
      FX.shake(stage, 16, 520);

      FX.burst(p.x, p.y, {
        count: 30, colors: ['#94a3b8', '#64748b', '#fb7185'],
        speed: [90, 320], gravity: 1000, size: [1.6, 4.4],
        life: [0.55, 1.1], shape: 'square', glow: true,
      });

      FX.text(p.x, p.y + 74, '超时', {
        size: 30, color: '#fb7185', life: 1.2, vy: -40, g: -20, glow: true,
      });

      const ghost = $('#answerGhost');
      ghost.textContent = correctAnswer;
      ghost.style.opacity = '0';
      ghost.animate(
        [
          { transform: 'translateY(-46px) scale(1.5)', opacity: 0 },
          { transform: 'translateY(0) scale(1)', opacity: 1 },
        ],
        { duration: 320, easing: 'cubic-bezier(.34,1.56,.64,1)', fill: 'forwards' }
      );

      SFX.play(SFX.ID.TIMEOUT, { vol: 0.6 });
      setTimeout(() => SFX.play(SFX.ID.WRONG, { vol: 0.5 }), 120);
    },

    /* ---------- 连击 ---------- */
    combo(n) {
      const el = $('#hudCombo');
      const num = $('#hudComboNum');
      const fire = el.querySelector('.fire');

      el.classList.add('on');
      num.textContent = '×' + n;
      fire.textContent = n >= 5 ? '💥' : n >= 3 ? '🔥🔥' : '🔥';

      el.classList.remove('pop');
      void el.offsetWidth;
      el.classList.add('pop');

      Game.comboTimer = COMBO_WINDOW;
      $('#comboFill').style.width = '100%';
      $('.combo-bar').classList.remove('low');

      SFX.playCombo(n);

      const p = FX.toLocal(el);
      FX.burst(p.x, p.y, {
        count: Math.min(30, 6 + n * 3),
        colors: ['#ff9f43', '#ffd970', '#fff6cc'],
        speed: [60, 190], gravity: -60, size: [1.4, 3.4],
        life: [0.35, 0.7], shape: 'spark', glow: true,
      });
    },

    comboBreak(n) {
      const el = $('#hudCombo');
      if (n < 2) { el.classList.remove('on'); return; }
      const p = FX.toLocal(el);
      FX.burst(p.x, p.y, {
        count: 22, colors: ['#64748b', '#94a3b8', '#475569'],
        speed: [50, 200], gravity: 700, size: [1.4, 3.2],
        life: [0.5, 1.0], shape: 'square', glow: false,
      });
      SFX.play(SFX.ID.COMBO_BREAK, { vol: 0.45 });
      el.classList.remove('on');
    },

    /* ---------- 进度点 ---------- */
    dot(el) {
      if (!el) return;
      el.classList.add('hit');
      setTimeout(() => el.classList.remove('hit'), 420);
    },

    /* ---------- 倒计时滴答 ---------- */
    warn() {
      SFX.play(SFX.ID.KEY, { vol: 0.3, rate: 1.35, throttle: 300 });
    },

    /* ---------- 关卡通过 ---------- */
    async levelClear(stars) {
      const starEls = $$('#resStars span');
      SFX.play(SFX.ID.LEVEL_CLEAR, { vol: 0.62 });

      for (let i = 0; i < 3; i++) {
        const s = starEls[i];
        s.className = '';
        if (i < stars) {
          s.classList.add('on');
          const p = FX.toLocal(s);
          FX.burst(p.x, p.y, {
            count: 16, colors: ['#ffd970', '#fff6cc', '#ff9f43'],
            speed: [80, 240], gravity: 520, size: [1.6, 4], life: [0.4, 0.85],
            shape: 'star', glow: true,
          });
          FX.ring(p.x, p.y, { r0: 8, r1: 76, life: 0.45, color: '#ffd970', width: 3 });
          SFX.play(SFX.ID.STAR, { vol: 0.5, rate: 1 + i * 0.12 });
        } else {
          s.classList.add('off');
        }
        await sleep(180);
      }

      if (stars >= 3) {
        await sleep(120);
        FX.confetti({ count: 110 });
        SFX.play(SFX.ID.PERFECT, { vol: 0.55 });
        FX.flash(flashEl, 'radial-gradient(circle at 50% 38%,rgba(255,215,110,.7),transparent 60%)', 520);
      }
    },

    /* ---------- 失败 ---------- */
    async fail() {
      FX.shake(stage, 18, 620);
      SFX.play(SFX.ID.FAIL, { vol: 0.65 });
      await sleep(120);
      SFX.play(SFX.ID.TIMEOUT, { vol: 0.5 });
    },

    /* ---------- 拼图碎片飞入 ---------- */
    async pieceFly(newIndex) {
      const mini = $$('#resMini i');
      const target = mini[newIndex];
      if (!target) return;

      const to = FX.toLocal(target);
      const from = { x: FX.size.w / 2, y: FX.size.h * 0.28 };

      for (let k = 0; k < 14; k++) {
        const t = k / 14;
        const x = from.x + (to.x - from.x) * t;
        const y = from.y + (to.y - from.y) * t - Math.sin(t * Math.PI) * 60;
        setTimeout(() => {
          FX.burst(x, y, {
            count: 2, colors: ['#a78bfa', '#c4b5fd', '#ffd970'],
            speed: [10, 60], gravity: 80, size: [1.4, 3],
            life: [0.3, 0.6], glow: true,
          });
        }, k * 22);
      }

      SFX.play(SFX.ID.PUZZLE_FLY, { vol: 0.6 });

      target.classList.add('on');
      target.classList.add('new');
      setTimeout(() => target.classList.remove('new'), 700);
    },

    /* ---------- 拼图集齐 ---------- */
    async puzzleComplete() {
      await sleep(300);
      FX.confetti({ count: 140 });
      FX.ring(FX.size.w / 2, FX.size.h / 2, {
        r0: 20, r1: 340, life: 0.9, color: '#ffd970', width: 6, alpha: 1,
      });
      SFX.play(SFX.ID.PUZZLE_DONE, { vol: 0.7 });
      FX.flash(flashEl, 'radial-gradient(circle at 50% 45%,rgba(255,240,190,.85),transparent 55%)', 700);
      toast('🏆 藏宝图集齐！');
    },
  };

  /* ---------- Toast ---------- */
  let toastTimer = 0;
  function toast(msg, ms = 1600) {
    toastEl.textContent = msg;
    toastEl.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('on'), ms);
  }

  /* ══════════════════════════════════════════════════════════════════
   *  输入状态机 —— 极简版
   *
   *  只有三个动作：数字、退格、提交。
   *  系统在玩家按下提交之前，绝不做任何判断、绝不自动提交。
   * ══════════════════════════════════════════════════════════════════ */
  const Input = {
    buffer: '',
    tShow: 0,
    tFirstKey: 0,
    tLastKey: 0,
    tSubmit: 0,
    armed: false,
    locked: false,
    onComplete: null,

    reset() {
      this.buffer = '';
      this.tFirstKey = 0;
      this.tLastKey = 0;
      this.tSubmit = 0;
      this.armed = false;
      this.locked = false;
      $('#answerText').textContent = '';
      $('#answerGhost').textContent = '';
      $('#answerGhost').style.opacity = '0';
      $('#answerbox').className = 'answerbox';
      $('#keypad .ok').classList.remove('ready');
    },

    /** 题目入场动画结束后才开始计时与接受输入 */
    arm(delay, onReady) {
      requestAnimationFrame(() => requestAnimationFrame(() => {
        setTimeout(() => {
          this.tShow = performance.now();
          this.armed = true;
          onReady && onReady();
        }, delay);
      }));
    },

    digit(d) {
      if (!this.armed || this.locked) return;
      if (this.buffer.length >= 2) return;   // 最大答案 81 → 最多 2 位

      const now = performance.now();
      if (!this.buffer) this.tFirstKey = now;
      this.tLastKey = now;
      this.buffer += d;

      $('#answerText').textContent = this.buffer;
      $('#keypad .ok').classList.add('ready');

      const box = $('#answerbox');
      box.animate(
        [{ transform: 'scale(1)' }, { transform: 'scale(1.06)' }, { transform: 'scale(1)' }],
        { duration: 110, easing: 'ease-out' }
      );

      Juice.tap();
    },

    backspace() {
      if (!this.armed || this.locked) return;
      if (!this.buffer) return;
      this.buffer = this.buffer.slice(0, -1);
      this.tLastKey = performance.now();
      $('#answerText').textContent = this.buffer;
      if (!this.buffer) $('#keypad .ok').classList.remove('ready');
      Juice.tap();
    },

    submit() {
      if (!this.armed || this.locked || !this.buffer) return;
      this.locked = true;
      this.tSubmit = performance.now();

      const value = parseInt(this.buffer, 10);
      const timing = {
        tShow: this.tShow,
        tFirstKey: this.tFirstKey,
        tLastKey: this.tLastKey,
        tSubmit: this.tSubmit,
        totalTime: this.tSubmit - this.tShow,
        thinkTime: this.tFirstKey - this.tShow,
        inputTime: this.tLastKey - this.tFirstKey,
        commitTime: this.tSubmit - this.tLastKey,
      };
      this.onComplete && this.onComplete(value, timing);
    },
  };

  /* ══════════════════════════════════════════════════════════════════
   *  游戏引擎 —— 每题独立倒计时
   * ══════════════════════════════════════════════════════════════════ */
  const Game = {
    ch: 1,
    lv: 1,
    level: null,
    questions: [],
    index: 0,
    combo: 0,
    maxCombo: 0,
    comboTimer: 0,
    attempts: [],

    qLimitMs: 0,
    qRemainMs: 0,
    rafId: 0,
    lastTick: 0,
    lastTickSecond: -1,
    running: false,

    /* ---------------------------------------------------------- 开始 */
    start(ch, lv) {
      this.ch = ch;
      this.lv = lv;
      this.level = Difficulty.LEVELS[lv - 1];
      this.questions = Difficulty.generate(this.level, Save.data.mastery, {
        curve: Save.data.settings.curve,
      });
      this.index = 0;
      this.combo = 0;
      this.maxCombo = 0;
      this.comboTimer = 0;
      this.attempts = [];
      this.qLimitMs = Math.round(this.level.qTime * 1000);

      UI.showScreen('play');
      UI.renderPlay();
      this.beginQuestion();
    },

    /* ---------------------------------------------------------- 每题开始 */
    beginQuestion() {
      const q = this.questions[this.index];
      Input.reset();

      $('#qA').textContent = q.a;
      $('#qB').textContent = q.b;

      const qEl = $('#question');
      qEl.classList.remove('enter');
      void qEl.offsetWidth;
      qEl.classList.add('enter');

      this.qRemainMs = this.qLimitMs;
      this.lastTickSecond = -1;
      this.updateTimerUI();
      UI.renderDots();

      Input.onComplete = (value, timing) => this.answer(value, timing);

      // 入场动画 260ms → 300ms 后可读、可输入、开始倒计时
      Input.arm(300, () => this.startQuestionTimer());
    },

    /* ---------------------------------------------------------- 每题倒计时 */
    startQuestionTimer() {
      this.running = true;
      this.lastTick = performance.now();

      const tick = (now) => {
        if (!this.running) return;
        const dt = now - this.lastTick;
        this.lastTick = now;
        this.qRemainMs -= dt;

        if (this.qRemainMs <= 0) {
          this.qRemainMs = 0;
          this.updateTimerUI();
          this.timeout();
          return;
        }

        this.updateCombo(dt);
        this.updateTimerUI();
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    },

    stopTimer() {
      this.running = false;
      cancelAnimationFrame(this.rafId);
    },

    /* ---------------------------------------------------------- 提交 */
    answer(value, timing) {
      this.stopTimer();

      const q = this.questions[this.index];
      const correct = value === q.answer;
      const fast = timing.totalTime <= this.qLimitMs * FAST_RATIO;

      this.attempts.push({
        a: q.a, b: q.b, answer: q.answer,
        userAnswer: value, correct, timeout: false,
        remainMs: this.qRemainMs,
        ...timing,
        tier: q.tier,
      });
      Save.updateMastery(q.key, correct, timing.totalTime);

      const box = $('#answerbox');

      if (correct) {
        this.combo++;
        this.maxCombo = Math.max(this.maxCombo, this.combo);
        this.comboTimer = COMBO_WINDOW;

        Juice.correct(box, this.combo, fast);
        if (this.combo >= 2) setTimeout(() => Juice.combo(this.combo), 60);
        Juice.dot($$('#dots i')[this.index]);

        setTimeout(() => this.next(), 420);
      } else {
        Juice.wrong(box, q.answer);
        this.breakCombo();
        this.comboTimer = 0;
        setTimeout(() => this.finish(false), 1250);
      }
    },

    /* ---------------------------------------------------------- 超时 */
    timeout() {
      this.stopTimer();
      Input.locked = true;

      const q = this.questions[this.index];
      const now = performance.now();

      this.attempts.push({
        a: q.a, b: q.b, answer: q.answer,
        userAnswer: null, correct: false, timeout: true,
        remainMs: 0,
        tShow: Input.tShow,
        tFirstKey: Input.tFirstKey || 0,
        tLastKey: Input.tLastKey || 0,
        tSubmit: now,
        totalTime: this.qLimitMs,
        thinkTime: Input.tFirstKey ? Input.tFirstKey - Input.tShow : this.qLimitMs,
        inputTime: Input.tLastKey && Input.tFirstKey ? Input.tLastKey - Input.tFirstKey : 0,
        commitTime: 0,
        tier: q.tier,
      });
      Save.updateMastery(q.key, false, this.qLimitMs);

      this.breakCombo();
      this.comboTimer = 0;

      Juice.timeout(q.answer);
      setTimeout(() => this.finish(false, true), 1400);
    },

    /* ---------------------------------------------------------- 下一题 */
    next() {
      this.index++;
      if (this.index >= this.questions.length) {
        this.finish(true);
        return;
      }
      this.beginQuestion();
    },

    /* ---------------------------------------------------------- 连击窗口 */
    updateCombo(dt) {
      if (this.comboTimer <= 0) return;
      const drain = (dt * (7 - Math.min(this.combo, 7))) / 6;
      this.comboTimer -= drain;

      if (this.comboTimer <= 0) {
        this.comboTimer = 0;
        this.breakCombo();
        return;
      }
      const frac = this.comboTimer / COMBO_WINDOW;
      $('#comboFill').style.width = (frac * 100).toFixed(1) + '%';
      $('.combo-bar').classList.toggle('low', frac < 0.28);
    },

    breakCombo() {
      if (this.combo < 2) {
        this.combo = 0;
        $('#hudCombo').classList.remove('on');
        return;
      }
      Juice.comboBreak(this.combo);
      this.combo = 0;
      $('#comboFill').style.width = '0%';
    },

    /* ---------------------------------------------------------- 倒计时 UI */
    updateTimerUI() {
      const el = $('#hudTimer');
      el.textContent = fmtQ(this.qRemainMs);

      const frac = this.qLimitMs > 0 ? this.qRemainMs / this.qLimitMs : 0;
      $('#timebarFill').style.width = (frac * 100).toFixed(1) + '%';

      const warn = frac <= 0.35;
      el.classList.toggle('warn', warn);
      $('#timebar').classList.toggle('warn', warn);
      $('#hurry').classList.toggle('on', warn);

      // 最后 3 秒每秒滴答
      if (this.qRemainMs <= 3000 && this.qRemainMs > 0) {
        const sec = Math.ceil(this.qRemainMs / 1000);
        if (sec !== this.lastTickSecond) {
          this.lastTickSecond = sec;
          Juice.warn();
        }
      }
    },

    /* ---------------------------------------------------------- 结算 */
    async finish(passed, byTimeout = false) {
      this.stopTimer();
      Input.locked = true;

      const n = this.questions.length;
      const totalLimit = n * this.qLimitMs;
      const totalRemain = this.attempts.reduce((s, a) => s + (a.remainMs || 0), 0);
      const ratio = totalLimit > 0 ? totalRemain / totalLimit : 0;
      const stars = passed ? Difficulty.stars(ratio) : 0;

      const usedMs = this.attempts.reduce((s, a) => s + (a.totalTime || 0), 0);

      const prev = Save.levelResult(this.ch, this.lv);
      const firstClear = passed && (!prev || prev.stars === 0);

      const coins = passed
        ? Math.floor(totalRemain / 5000) * 10 + (stars >= 3 ? 20 : 0) + (firstClear ? 50 : 0)
        : 0;
      Save.data.coins += coins;

      if (passed) {
        Save.setLevelResult(this.ch, this.lv, {
          stars: Math.max(stars, prev?.stars || 0),
          time: Math.min(usedMs, prev?.time || Infinity),
          best: Math.min(...this.attempts.map((a) => a.totalTime).filter((t) => t > 0)),
          date: Date.now(),
        });
      }
      Save.data.history.push({ ch: this.ch, lv: this.lv, passed, stars, usedMs, date: Date.now() });
      Save.save();

      UI.renderResult({
        passed, stars, usedMs, coins, firstClear, byTimeout,
        totalRemain, totalLimit,
      });

      UI.showScreen('result');

      if (passed) {
        await Juice.levelClear(stars);
        if (firstClear) {
          await sleep(220);
          await Juice.pieceFly(this.lv - 1);
          if (this.lv === 6) await Juice.puzzleComplete();
        }
      } else {
        await Juice.fail();
      }
    },
  };

  /* ══════════════════════════════════════════════════════════════════
   *  UI 渲染
   * ══════════════════════════════════════════════════════════════════ */
  const UI = {
    screen: 'home',

    showScreen(name) {
      $$('.screen').forEach((s) => s.classList.toggle('on', s.id === name));
      stage.dataset.screen = name;
      this.screen = name;
      if (name === 'home') this.renderHome();
      if (name === 'album') this.renderAlbum();
    },

    renderHome() {
      $('#hudCoins').textContent = Save.data.coins.toLocaleString();
      $('#hudPieces').textContent = `${Save.totalPieces()} / 36`;
      $('#hudStars').textContent = Save.totalStars();

      const unlocked = Difficulty.CHAPTERS.filter((c) => Save.chapterUnlocked(c.id)).length;
      $('#hudUnlock').textContent = `已解锁 ${unlocked} / 6`;

      const grid = $('#chapterGrid');
      grid.innerHTML = '';

      Difficulty.CHAPTERS.forEach((c) => {
        const unlockedCh = Save.chapterUnlocked(c.id);
        const cleared = Save.chapterCleared(c.id);
        const stars = Save.chapterStars(c.id);

        const el = document.createElement('div');
        el.className = 'chap' + (unlockedCh ? '' : ' locked');
        el.innerHTML = `
          <div class="thumb" style="background:linear-gradient(140deg,${c.c1},${c.c2})">${c.emoji}</div>
          ${unlockedCh ? '' : '<div class="lock">🔒</div>'}
          <div class="name">${c.name}</div>
          <div class="bar"><i style="width:${(cleared / 6) * 100}%"></i></div>
          <div class="meta">
            <span>${cleared} / 6 关</span>
            <span class="stars-mini">${'★'.repeat(Math.round(stars / 3))}${'☆'.repeat(3 - Math.round(stars / 3))}</span>
          </div>`;
        if (unlockedCh) el.onclick = () => { Juice.btn(); this.openSheet(c.id); };
        grid.appendChild(el);
      });
    },

    openSheet(chId) {
      const c = Difficulty.CHAPTERS[chId - 1];
      $('#sheetIco').textContent = c.emoji;
      $('#sheetIco').style.background = `linear-gradient(140deg,${c.c1},${c.c2})`;
      $('#sheetName').textContent = c.name;
      $('#sheetPoem').textContent = c.poem;

      const list = $('#lvList');
      list.innerHTML = '';

      Difficulty.LEVELS.forEach((lv) => {
        const unlockedLv = Save.levelUnlocked(chId, lv.id);
        const res = Save.levelResult(chId, lv.id);
        const stars = res?.stars || 0;

        const el = document.createElement('div');
        el.className = 'lv' + (unlockedLv ? '' : ' locked');
        el.innerHTML = `
          <div class="no">${lv.id}</div>
          <div class="info">
            <b>第 ${lv.id} 关 · ${lv.n} 题</b>
            <span>每题 ${lv.qTime.toFixed(1)} 秒 · 超时算错</span>
          </div>
          <div class="st">${'★'.repeat(stars)}<span class="off">${'★'.repeat(3 - stars)}</span></div>`;
        if (unlockedLv) {
          el.onclick = () => {
            Juice.btn();
            $('#sheet').classList.remove('on');
            setTimeout(() => Game.start(chId, lv.id), 180);
          };
        }
        list.appendChild(el);
      });

      $('#sheet').classList.add('on');
    },

    renderPlay() {
      $('#hudLevel').textContent = `${Game.ch}-${Game.lv}`;
      $('#timebarFill').style.width = '100%';
      $('#hudTimer').textContent = fmtQ(Game.qLimitMs);
      $('#hudTimer').classList.remove('warn');
      $('#timebar').classList.remove('warn');
      $('#hudCombo').classList.remove('on');
      $('#comboFill').style.width = '100%';
      $('.combo-bar').classList.remove('low');
      $('#hurry').classList.remove('on');
      $('#keypad .ok').classList.remove('ready');
      this.renderDots();
    },

    renderDots() {
      const dots = $('#dots');
      const n = Game.questions.length;
      if (dots.children.length !== n) {
        dots.innerHTML = '';
        for (let i = 0; i < n; i++) dots.appendChild(document.createElement('i'));
      }
      [...dots.children].forEach((d, i) => {
        d.className = '';
        if (i < Game.index) d.classList.add('done');
        else if (i === Game.index) d.classList.add('now');
      });
    },

    renderResult({ passed, stars, usedMs, coins, firstClear, byTimeout }) {
      const c = Difficulty.CHAPTERS[Game.ch - 1];

      $('#resTitle').textContent = passed
        ? '关卡通过！'
        : (byTimeout ? '超时了' : '再试一次');
      $('#resSub').textContent = `${Game.ch}-${Game.lv} · ${c.name}`;

      $('#resTime').textContent = fmtS(usedMs);
      $('#resAcc').textContent = `${Game.attempts.filter((a) => a.correct).length} / ${Game.attempts.length}`;

      const times = Game.attempts.map((a) => a.totalTime).filter((t) => t > 0);
      const avg = times.length ? times.reduce((a, b) => a + b, 0) / times.length : 0;
      $('#resAvg').textContent = times.length ? (avg / 1000).toFixed(2) + 's' : '—';
      $('#resBest').textContent = times.length ? (Math.min(...times) / 1000).toFixed(2) + 's' : '—';

      $('#resPuzzle').textContent = firstClear ? '🧩 +1' : '🧩 —';
      $('#resCoins').textContent = `🪙 +${coins}`;

      $('#resChapName').textContent = c.name;

      const mini = $('#resMini');
      mini.innerHTML = '';
      const cleared = Save.chapterCleared(Game.ch);
      for (let i = 0; i < 6; i++) {
        const it = document.createElement('i');
        if (i < cleared) it.classList.add('on');
        mini.appendChild(it);
      }
      $('#resMiniCount').textContent = `${cleared} / 6`;

      const nextBtn = $('#btnNext');
      if (passed && Game.lv < 6) {
        nextBtn.textContent = '下一关 →';
        nextBtn.onclick = () => { Juice.btn(); Game.start(Game.ch, Game.lv + 1); };
      } else if (passed && Game.lv === 6) {
        nextBtn.textContent = '返回章节';
        nextBtn.onclick = () => { Juice.btn(); this.showScreen('home'); };
      } else {
        nextBtn.textContent = '重试';
        nextBtn.onclick = () => { Juice.btn(); Game.start(Game.ch, Game.lv); };
      }

      $('#btnRetry').onclick = () => { Juice.btn(); Game.start(Game.ch, Game.lv); };
    },

    renderAlbum() {
      $('#albumCount').textContent = `${Save.totalPieces()} / 36`;
      const grid = $('#albumGrid');
      grid.innerHTML = '';

      Difficulty.CHAPTERS.forEach((c) => {
        const cleared = Save.chapterCleared(c.id);
        const el = document.createElement('div');
        el.className = 'puz' + (cleared === 0 ? ' locked' : '');

        let art = '';
        for (let i = 0; i < 6; i++) {
          art += `<i class="${i < cleared ? '' : 'off'}" style="${i < cleared ? `background:linear-gradient(140deg,${c.c1},${c.c2})` : ''}"></i>`;
        }

        el.innerHTML = `
          ${cleared >= 6 ? '<div class="done-tag">已集齐</div>' : ''}
          <div class="art">${art}</div>
          <div class="cap"><b>${c.name}</b><span>${cleared}/6</span></div>`;
        grid.appendChild(el);
      });
    },
  };

  /* ══════════════════════════════════════════════════════════════════
   *  输入绑定
   * ══════════════════════════════════════════════════════════════════ */
  function bindInput() {
    window.addEventListener('keydown', (e) => {
      if (UI.screen !== 'play') {
        if (e.key === 'Escape') $('#sheet').classList.remove('on');
        return;
      }
      if (e.repeat) return;

      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        Input.digit(e.key);
        flashKey(e.key);
      } else if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault();
        Input.backspace();
        flashKey('del');
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        Input.submit();
        flashKey('ok');
      } else if (e.key === 'Escape') {
        e.preventDefault();
        quitToHome();
      }
    });

    $('#keypad').addEventListener('pointerdown', (e) => {
      const btn = e.target.closest('.key');
      if (!btn) return;
      e.preventDefault();

      const r = document.createElement('span');
      r.className = 'ripple';
      const rect = btn.getBoundingClientRect();
      const size = Math.max(rect.width, rect.height);
      r.style.width = r.style.height = size + 'px';
      r.style.left = e.clientX - rect.left - size / 2 + 'px';
      r.style.top = e.clientY - rect.top - size / 2 + 'px';
      btn.appendChild(r);
      setTimeout(() => r.remove(), 460);

      const k = btn.dataset.k;
      if (k === 'del') Input.backspace();
      else if (k === 'ok') Input.submit();
      else Input.digit(k);
    });
  }

  function flashKey(k) {
    const btn = $(`.key[data-k="${k}"]`);
    if (!btn) return;
    btn.classList.add('press');
    setTimeout(() => btn.classList.remove('press'), 90);
  }

  function quitToHome() {
    Game.stopTimer();
    Input.locked = true;
    Juice.btn();
    $('#hurry').classList.remove('on');
    $('#hudCombo').classList.remove('on');
    UI.showScreen('home');
  }

  /* ══════════════════════════════════════════════════════════════════
   *  启动
   * ══════════════════════════════════════════════════════════════════ */
  async function boot() {
    Save.load();
    FX.init($('#fx'));
    SFX.preload();
    SFX.setEnabled(Save.data.settings.sound !== false);

    bindInput();

    $('#btnQuit').onclick = quitToHome;
    $('#btnAlbumBack').onclick = () => { Juice.btn(); UI.showScreen('home'); };
    $('#navAlbum').onclick = () => { Juice.btn(); UI.showScreen('album'); };
    $('#navWrong').onclick = () => { Juice.btn(); toast('错题本开发中'); };
    $('#navStats').onclick = () => { Juice.btn(); toast('数据统计开发中'); };

    $('#sheet').addEventListener('click', (e) => {
      if (e.target.id === 'sheet') $('#sheet').classList.remove('on');
    });

    $('#sound').onclick = () => {
      const on = !SFX.enabled;
      SFX.setEnabled(on);
      Save.data.settings.sound = on;
      Save.save();
      $('#sound').classList.toggle('off', !on);
      if (on) Juice.btn();
    };
    $('#sound').classList.toggle('off', !SFX.enabled);

    UI.showScreen('home');

    const unlock = () => {
      SFX.preload();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });

    window.__MR = { Save, Game, UI, Juice, Input, FX, SFX };

    console.log('%c乘法竞速赛 v0.2 · 每题限时模式', 'color:#ffc94d;font-weight:900;font-size:14px');
  }

  boot();
})();
