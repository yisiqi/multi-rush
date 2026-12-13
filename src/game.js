/* ============================================================================
 *  GAME — 乘法竞速赛
 *
 *  v0.3：按 design/ 的新设计重构
 *    · 视觉层：藏宝群岛地图 + 日/夜间双主题 + 设计系统组件
 *    · 逻辑层：保留每题独立倒计时、显式确认、五档难度、错题权重
 *    · 动效：使用 design/motion 定义的时序（不使用旧的粒子轰炸）
 *
 *  输入模型（未变）
 *    每题有独立时限。时限内数字键随意输入、退格随意改；按 ✓ / Enter 才提交；
 *    倒计时归零判「未回答」。系统永不猜测、永不自动提交。
 * ==========================================================================*/
(function () {
  'use strict';

  /* ─────────────────────────── 常量 ─────────────────────────── */
  // 所有可调数值与公式统一取自 config/gameplay.js（深度冻结，只读不写）
  const G = window.Gameplay.config;
  const R = window.Gameplay.rules;

  const $ = (sel, scope = document) => scope.querySelector(sel);
  const $$ = (sel, scope = document) => [...scope.querySelectorAll(sel)];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const f2 = (n) => n.toFixed(2);

  const CHAPTERS = G.board.chapters;      // [{id,name,poem,slug,...}]

  /* ══════════════════════════════════════════════════════════════════
   *  存档
   * ══════════════════════════════════════════════════════════════════ */
  const Save = {
    KEY: G.storage.saveKey,
    data: null,

    defaults() {
      return {
        version: G.storage.saveVersion,
        chapters: {},                       // { "1": { "1": {stars,time,best,date} } }
        mastery: {},                        // { "7x8": {seen,correct,wrong,avgTime,mastery} }
        questionDifficulty: {},             // 按题面顺序独立记录，如 "7x8" / "8x7"
        coins: 0,
        settings: { ...G.defaults.settings }, // 配置被冻结 → 必须展开拷贝后再改
        history: [],
      };
    },

    load() {
      try {
        const raw = localStorage.getItem(this.KEY);
        const saved = raw ? JSON.parse(raw) : null;
        const defaults = this.defaults();
        this.data = {
          ...defaults,
          ...saved,
          mastery: saved?.mastery ?? defaults.mastery,
          questionDifficulty: saved?.questionDifficulty ?? R.migrateQuestionDifficulty(saved?.mastery),
          settings: { ...defaults.settings, ...saved?.settings },
        };
      } catch { this.data = this.defaults(); }
      return this.data;
    },

    save() {
      try { localStorage.setItem(this.KEY, JSON.stringify(this.data)); } catch { /* 无痕模式 */ }
    },

    /* ---------- 幕 ---------- */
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
      return R.isChapterUnlocked(ch, this.chapterCleared(ch - 1));
    },
    levelUnlocked(ch, lv) {
      return R.isLevelUnlocked(lv, this.levelResult(ch, lv - 1)?.stars);
    },

    /* 当前正在推进的节 / 幕 */
    currentChapter() {
      for (const c of G.board.chapters) {
        if (this.chapterUnlocked(c.id) && this.chapterCleared(c.id) < R.levelsPerChapter) return c.id;
      }
      const chapters = G.board.chapters;
      return chapters.length ? chapters[chapters.length - 1].id : 1;
    },
    currentLevel(ch) {
      for (let lv = 1; lv <= R.levelsPerChapter; lv++) {
        if ((this.levelResult(ch, lv)?.stars || 0) === 0) return lv;
      }
      return R.levelsPerChapter;
    },

    recordAnswer({ a, b, key, operation }, correct, totalTime, limitMs) {
      const question = R.questionKey(a, b, operation);
      const { mastery, questionDifficulty } = this.data;
      mastery[key] = R.nextMasteryEntry(mastery[key], correct, totalTime);
      questionDifficulty[question] = R.nextQuestionDifficulty(questionDifficulty[question], correct, totalTime, limitMs);
      this.save();
    },
  };

  /* ══════════════════════════════════════════════════════════════════
   *  Toast / Dialog
   * ══════════════════════════════════════════════════════════════════ */
  const toastEl = $('#toast');
  let toastTimer = 0;
  function notify(msg, ms = 1700) {
    toastEl.textContent = msg;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.textContent = ''; }, ms);
  }

  const dialogEl = $('#dialog');
  let dialogReturn = null;

  function openDialog(body) {
    dialogReturn = document.activeElement;
    dialogEl.innerHTML = '<div class="dialog-wrap">' + body + '</div>';
    if (!dialogEl.open) dialogEl.showModal();
  }
  function closeDialog() {
    if (dialogEl.open) dialogEl.close();
  }
  const closeButton = () =>
    '<button class="icon-button" data-action="close" aria-label="关闭">' + UI.icon('close') + '</button>';

  /* ══════════════════════════════════════════════════════════════════
   *  主题（日间 / 夜间 / 跟随系统）
   * ══════════════════════════════════════════════════════════════════ */
  const Theme = {
    mode: 'auto',
    media: window.matchMedia('(prefers-color-scheme: dark)'),

    actual() {
      return this.mode === 'auto' ? (this.media.matches ? 'night' : 'day') : this.mode;
    },

    apply(mode, persist = true) {
      this.mode = ['auto', 'day', 'night'].includes(mode) ? mode : 'auto';
      const actual = this.actual();
      document.documentElement.dataset.theme = actual;

      const iconSlot = $('#themeIcon');
      if (iconSlot) iconSlot.innerHTML = UI.icon(actual === 'day' ? 'sun' : 'moon');

      const meta = $('meta[name="theme-color"]');
      if (meta) meta.content = actual === 'day' ? '#f1f1e7' : '#101e2c';

      $$('[data-theme-mode]').forEach((b) =>
        b.setAttribute('aria-pressed', String(b.dataset.themeMode === this.mode)));

      if (persist) {
        Save.data.settings.theme = this.mode;
        Save.save();
      }
      if (window.FX && FX.setTheme) FX.setTheme(actual);
    },

    /** 粒子层取色 */
    palette() {
      return this.actual() === 'day'
        ? { accent: '#ffcb79', gold: '#98611f', teal: '#1d615b', green: '#226a4f', warn: '#a24829', ink: '#392e23' }
        : { accent: '#ffd183', gold: '#ffd183', teal: '#a0dfcb', green: '#a3e6bf', warn: '#ffc29d', ink: '#f2eee1' };
    },
  };

  /* ══════════════════════════════════════════════════════════════════
   *  命中音效与动画
   * ══════════════════════════════════════════════════════════════════ */
  const Juice = {
    tap() { SFX.play(SFX.ID.KEY, { vol: 0.20, throttle: 28 }); },
    btn() { SFX.play(SFX.ID.TAP, { vol: 0.32, throttle: 60 }); },

    correct(hit) {
      SFX.playRhythm(hit);
      const answer = $('.answer');
      if (reduced() || !answer || !hit.sparks) return;
      const { x, y } = FX.toLocal(answer);
      const gold = hit.kind === 'perfect' || hit.kind === 'blaze';
      const chain = hit.kind === 'combo' || hit.kind === 'blaze';
      if (hit.kind !== 'good') {
        FX.ring(x, y, { r0: 28, r1: chain ? 94 : 73, life: 0.42, color: hit.accent, width: chain ? 5 : 3 });
      }
      if (chain) {
        FX.beam(x, y, { r0: 37, r1: 78, len: 22, life: 0.36, color: hit.accent });
      }
      // 两束侧向星芒，给算式和输入留出中间区域。
      for (const side of [-1, 1]) {
        const angle = side === 1 ? 0 : Math.PI;
        FX.burst(x + side * 48, y, {
          count: hit.sparks / 2, spread: [angle - 0.86, angle + 0.86],
          colors: [hit.accent, gold ? '#ff7735' : '#129fbb'],
          speed: [85, chain ? 290 : 195], gravity: 145, size: [2.8, gold ? 7 : 4],
          life: [0.44, 0.71], shape: gold ? 'star' : 'spark', glow: true,
        });
      }
      if (hit.kind === 'blaze') {
        setTimeout(() => {
          if (!answer.isConnected || reduced()) return;
          FX.ring(x, y, { r0: 31, r1: 108, life: 0.45, color: '#ff7133', width: 3 });
        }, 160);
      }
    },

    wrong(timeout = false) {
      SFX.stopHit();
      SFX.play('wrong', { vol: timeout ? 0.52 : 0.75, rate: timeout ? 0.9 : 1 });
    },

    star(i) {
      if (i === R.regularMaxStars) SFX.play('crown', { vol: 0.75 });
      else SFX.play(SFX.ID.STAR, { vol: 0.42, rate: 1 + i * 0.12 });
    },

    levelClear() { SFX.play(SFX.ID.LEVEL_CLEAR, { vol: 0.46 }); },
    piece() { SFX.play(SFX.ID.PUZZLE_FLY, { vol: 0.55 }); },
    puzzleDone() { SFX.play(SFX.ID.PUZZLE_DONE, { vol: 0.66 }); },
    warn() { SFX.play(SFX.ID.KEY, { vol: 0.26, rate: 1.35, throttle: 300 }); },

    /** 极少量粒子点缀（设计以控件内动效为主，粒子只做锦上添花） */
    sparkle(el, count = 10) {
      if (reduced() || !el) return;
      const p = FX.toLocal(el);
      const pal = Theme.palette();
      FX.burst(p.x, p.y, {
        count,
        colors: [pal.accent, pal.gold, pal.teal],
        speed: [50, 190], gravity: 420, size: [1.4, 3.2],
        life: [0.35, 0.75], shape: 'circle', glow: false,
      });
    },

    confetti(fromEl, count = 42) {
      if (reduced()) return;
      const pal = Theme.palette();
      const box = fromEl ? fromEl.getBoundingClientRect() : { left: 0, width: window.innerWidth, top: 0 };
      FX.confetti({
        count,
        x: box.left + box.width / 2,
        y: box.top + 10,
        spreadX: box.width,
        colors: [pal.accent, pal.teal, pal.green, pal.gold],
        gravity: 640,
      });
    },

    /** 拼图碎片沿弧线飞入目标格（时序与 design/motion 一致） */
    async flyPiece(fromEl, toEl, bgImage) {
      if (!fromEl || !toEl) return;
      if (reduced()) return;

      const start = fromEl.getBoundingClientRect();
      const end = toEl.getBoundingClientRect();
      const sprite = document.createElement('div');
        sprite.className = 'fly-piece';
      sprite.style.left = start.left + 'px';
      sprite.style.top = start.top + 'px';
      sprite.style.width = Math.max(28, end.width) + 'px';
      sprite.style.height = Math.max(28, end.height) + 'px';
      if (bgImage) {
        sprite.style.backgroundImage = `url("${bgImage}")`;
        sprite.style.backgroundPosition = toEl.style.backgroundPosition || '0% 0%';
      }
      document.body.appendChild(sprite);

      const frames = Array.from({ length: 9 }, (_, i) => {
        const t = i / 8;
        const y = (end.top - start.top) * t - Math.sin(Math.PI * t) * 27;
        const x = (end.left - start.left) * t;
        const rot = 23 * Math.sin(Math.PI * t);
        return { transform: `translate(${x}px,${y}px) rotate(${rot}deg)` };
      });

      const anim = sprite.animate(frames, {
        duration: 380,
        easing: 'cubic-bezier(.22,.72,.27,1)',
        fill: 'forwards',
      });
      try { await anim.finished; } catch { /* 被打断 */ }
      sprite.remove();
    },
  };

  /* ══════════════════════════════════════════════════════════════════
   *  输入状态机（极简：数字 / 退格 / 确认）
   * ══════════════════════════════════════════════════════════════════ */
  const Input = {
    buffer: '',
    tFirstKey: null,
    tLastKey: null,
    armed: false,
    locked: false,
    onComplete: null,

    reset() {
      this.buffer = '';
      this.tFirstKey = null;
      this.tLastKey = null;
      this.armed = false;
      this.locked = false;
    },

    digit(d) {
      if (!Game.running || !this.armed || this.locked) return;
      if (this.buffer.length >= G.board.answerMaxDigits) return;   // 最大答案 81 → 最多两位
      this.tLastKey = Game.elapsed();
      this.tFirstKey ??= this.tLastKey;
      this.buffer += d;
      UI.clearHit();

      UI.updateAnswer();
      UI.pressKey(d);
      Juice.tap();
    },

    backspace() {
      if (!Game.running || !this.armed || this.locked) return;
      if (!this.buffer) return;
      this.buffer = this.buffer.slice(0, -1);
      this.tLastKey = Game.elapsed();
      UI.updateAnswer();
      UI.pressKey('delete');
      Juice.tap();
    },

    submit() {
      if (!Game.running || !this.armed || this.locked || !this.buffer) return;
      this.locked = true;
      const totalTime = Game.elapsed();
      UI.pressKey('ok');

      this.onComplete?.(parseInt(this.buffer, 10), {
        totalTime,
        thinkTime: this.tFirstKey,
        inputTime: this.tLastKey - this.tFirstKey,
        commitTime: totalTime - this.tLastKey,
      });
    },
  };

  /* ══════════════════════════════════════════════════════════════════
   *  游戏引擎（每题独立倒计时）
   * ══════════════════════════════════════════════════════════════════ */
  const Game = {
    ch: 1,
    lv: 1,
    level: null,
    questions: [],
    index: 0,
    rhythm: R.startRhythm(),
    attempts: [],

    qLimitMs: 0,
    qRemainMs: 0,
    rafId: 0,
    lastTick: 0,
    lastTickSecond: -1,
    running: false,
    paused: false,
    pending: 0,
    locked: true,
    result: null,

    /* ---------------------------------------------------------- 开始 */
    start(ch, lv) {
      UI.mapWorld = null;
      this.ch = ch;
      this.lv = lv;
      this.level = R.levelForSection(ch, lv);
      this.questions = Difficulty.generate(this.level, Save.data.questionDifficulty, {
        curve: Save.data.settings.curve,
      });
      this.index = 0;
      this.stopTimer();
      UI.clearHit();
      SFX.stopHit();
      this.rhythm = R.startRhythm();
      this.attempts = [];
      this.result = null;
      this.paused = document.hidden;
      this.qLimitMs = R.qLimitMs(this.level);

      this.beginQuestion();
      window.scrollTo(0, 0);
    },

    /* ---------------------------------------------------------- 每题 */
    beginQuestion() {
      Input.reset();
      this.qRemainMs = this.qLimitMs;
      this.lastTickSecond = -1;
      this.locked = true;

      UI.show('play', { focus: false });
      UI.animateQuestion();

      Input.onComplete = (value, timing) => this.answer(value, timing);

      clearTimeout(this.pending);
      this.pending = setTimeout(() => {
        this.locked = false;
        Input.armed = true;
        Input.locked = false;
        if (!dialogEl.open && !this.paused && !document.hidden) this.startQuestionTimer();
      }, reduced() ? 0 : G.timing.entryMs);
    },

    /* ---------------------------------------------------------- 倒计时 */
    startQuestionTimer() {
      if (this.running) return;
      this.running = true;
      this.lastTick = performance.now();

      $('.play-panel').dataset.locked = 'false';
      UI.updateAnswer();

      const tick = (now) => {
        if (!this.running) return;
        this.qRemainMs = this.remaining(now);
        this.lastTick = Math.max(this.lastTick, now);
        this.updateTimerUI();
        if (this.qRemainMs <= 0) {
          this.timeout();
          return;
        }
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    },

    remaining(now = performance.now()) {
      return Math.max(0, this.qRemainMs - (this.running ? Math.max(0, now - this.lastTick) : 0));
    },

    elapsed() {
      return this.qLimitMs - this.remaining();
    },

    stopTimer() {
      this.running = false;
      cancelAnimationFrame(this.rafId);
    },

    pause() {
      this.qRemainMs = this.remaining();
      this.paused = true;
      this.stopTimer();
    },

    resume() {
      if (!this.paused || document.hidden || dialogEl.open) return;
      this.paused = false;
      if (UI.route === 'play' && !this.locked) this.startQuestionTimer();
    },

    /* ---------------------------------------------------------- 提交 */
    answer(value, timing) {
      if (timing.totalTime >= this.qLimitMs) {
        this.timeout();
        return;
      }
      this.stopTimer();
      this.locked = true;
      this.qRemainMs = this.qLimitMs - timing.totalTime;
      this.updateTimerUI(false);

      const q = this.questions[this.index];
      const correct = value === q.answer;
      const grade = correct ? R.answerGrade(timing.totalTime) : null;
      this.rhythm = R.rhythmHit(this.rhythm, grade);

      this.attempts.push({
        a: q.a, b: q.b, answer: q.answer, operation: q.operation,
        userAnswer: value, correct, timeout: false,
        remainMs: this.qRemainMs,
        ...timing,
        tier: q.tier,
      });
      UI.lockPanel();
      UI.updateRhythm();

      if (grade) {
        const hit = R.hitFeedback(grade, this.rhythm);
        Juice.correct(hit);
        UI.setAnswerState('correct', q.answer, grade);
        UI.showHit(hit);
        UI.markDot(this.index);
        const delay = reduced() ? G.timing.feedback.reduced.correctNextMs : G.timing.feedback.correctNextMs;
        const lastQuestion = this.index + 1 >= this.questions.length;

        clearTimeout(this.pending);
        this.pending = setTimeout(
          () => this.next(),
          lastQuestion ? Math.max(delay, hit.duration) : delay,
        );
      } else {
        UI.setAnswerState('wrong', q.answer);
        Juice.wrong();

        clearTimeout(this.pending);
        this.pending = setTimeout(
          () => this.finish(false),
          reduced() ? G.timing.feedback.reduced.wrongFinishMs : G.timing.feedback.wrongFinishMs,
        );
      }
      Save.recordAnswer(q, correct, timing.totalTime, this.qLimitMs);
    },

    /* ---------------------------------------------------------- 超时 */
    timeout() {
      this.stopTimer();
      this.locked = true;
      this.qRemainMs = 0;
      this.updateTimerUI(false);

      const q = this.questions[this.index];

      this.attempts.push({
        a: q.a, b: q.b, answer: q.answer, operation: q.operation,
        userAnswer: null, correct: false, timeout: true,
        remainMs: 0,
        totalTime: this.qLimitMs,
        thinkTime: Input.tFirstKey ?? this.qLimitMs,
        inputTime: (Input.tLastKey ?? 0) - (Input.tFirstKey ?? 0),
        commitTime: 0,
        tier: q.tier,
      });
      Save.recordAnswer(q, false, this.qLimitMs, this.qLimitMs);

      UI.lockPanel();
      UI.setAnswerState('timeout', q.answer);
      this.rhythm = R.rhythmHit(this.rhythm, null);
      UI.updateRhythm();
      Juice.wrong(true);

      clearTimeout(this.pending);
      this.pending = setTimeout(
        () => this.finish(false, true),
        reduced() ? G.timing.feedback.reduced.timeoutFinishMs : G.timing.feedback.timeoutFinishMs,
      );
    },

    /* ---------------------------------------------------------- 下一题 */
    next() {
      this.index++;
      if (this.index >= this.questions.length) { this.finish(true); return; }
      this.beginQuestion();
    },

    /* ---------------------------------------------------------- 计时 UI */
    updateTimerUI(warn = true) {
      const frac = this.qLimitMs > 0 ? this.qRemainMs / this.qLimitMs : 0;
      const grade = R.answerGrade(this.qLimitMs - this.qRemainMs);
      UI.setClock(this.qRemainMs, frac, R.isUrgent(frac), grade);

      if (warn && this.qRemainMs <= G.timing.warning.lastSecondsMs && this.qRemainMs > 0) {
        const sec = Math.ceil(this.qRemainMs / G.timing.warning.tickEveryMs);
        if (sec !== this.lastTickSecond) {
          this.lastTickSecond = sec;
          Juice.warn();
        }
      }
    },

    /* ---------------------------------------------------------- 结算 */
    finish(passed, byTimeout = false) {
      if (this.result) return;
      this.stopTimer();
      this.locked = true;
      clearTimeout(this.pending);

      const times = this.attempts.map((a) => a.totalTime).filter((t) => t > 0);
      const used = times.reduce((s, t) => s + t, 0);
      const avg = times.length ? used / times.length : 0;
      const answered = this.attempts.filter((a) => !a.timeout).map((a) => a.totalTime);
      const fastest = answered.length ? Math.min(...answered) : 0;

      const prev = Save.levelResult(this.ch, this.lv);
      const first = passed && (!prev || prev.stars === 0);
      const score = R.scoreAct(this.rhythm, this.questions.length, first);
      const { coins, stars } = score;

      Save.data.coins += coins;
      if (passed) {
        Save.setLevelResult(this.ch, this.lv, {
          stars: Math.max(stars, prev?.stars || 0),
          time: Math.min(used, prev?.time || Infinity),
          best: fastest,
          date: Date.now(),
        });
      }
      Save.data.history.push({ ch: this.ch, lv: this.lv, passed, stars, used, date: Date.now() });
      // 对局流水只保留最近 G.storage.historyCap 条（与原生版一致）
      if (Save.data.history.length > G.storage.historyCap) {
        Save.data.history.splice(0, Save.data.history.length - G.storage.historyCap);
      }
      Save.save();

      const last = this.attempts[this.attempts.length - 1] || {};

      this.result = {
        success: passed,
        byTimeout,
        ...score,
        time: used,
        count: this.attempts.length,
        correct: this.attempts.filter((a) => a.correct).length,
        average: avg,
        fastest,
        first,
        pair: [last.a ?? 0, last.b ?? 0],
        operation: last.operation,
        answer: last.answer,
        entry: last.userAnswer ?? null,
      };

      UI.show('result', { focus: false });

      if (passed) {
        const result = this.result;
        const reveal = (delay, action) => setTimeout(() => {
          if (this.result === result && UI.route === 'result') action();
        }, delay);
        Juice.levelClear();
        UI.animateStars();
        for (let i = 0; i < stars; i++) {
          reveal(i === R.regularMaxStars ? 440 : 85 + i * 130, () => {
            Juice.star(i);
            Juice.sparkle($$('.result-stars > *')[i], i === R.regularMaxStars ? 24 : 8);
          });
        }
        if (stars >= R.regularMaxStars) {
          reveal(stars === R.maxStars ? 450 : 350, () => Juice.confetti($('.result-panel'), stars === R.maxStars ? 64 : 32));
        }
        if (first) {
          reveal(stars === R.maxStars ? 1040 : 520, () => UI.flyPuzzlePiece());
          if (this.lv === R.levelsPerChapter) reveal(stars === R.maxStars ? 1630 : 1100, () => UI.puzzleComplete());
        }
      }
    },
  };

  /* ══════════════════════════════════════════════════════════════════
   *  UI —— 全部按 design/ 的标记结构渲染
   * ══════════════════════════════════════════════════════════════════ */
  const screenEl = $('#screen');
  const UI = {
    route: 'home',

    /* ---------------------------------------------------------- 基础件 */
    icon(name, cls = '') {
      return `<svg class="icon ${cls}" aria-hidden="true" focusable="false"><use href="#${name}"></use></svg>`;
    },
    art(index) { return `skin/assets/chapters/${CHAPTERS[index].slug}.svg`; },
    artOf(ch) { return this.art(ch - 1); },

    inventory() {
      return `<div class="inventory">
        <span aria-label="金币 ${Save.data.coins}">${this.icon('coin')}${Save.data.coins}</span>
        <span aria-label="拼图 ${Save.totalPieces()} / ${R.totalPieces}">${this.icon('puzzle')}${Save.totalPieces()} / ${R.totalPieces}</span>
        <span aria-label="星星 ${Save.totalStars()}">${this.icon('star')}${Save.totalStars()}</span>
      </div>`;
    },

    crumb(label, action = '', extra = '') {
      return `<div class="breadcrumb">
        <button class="icon-button" ${action ? `data-action="${action}"` : 'data-screen="home"'}
          aria-label="${action ? '离开本幕' : '返回首页'}">${this.icon('back')}</button>
        <div class="breadcrumb-label">${label}</div>${extra}
      </div>`;
    },

    /* ---------------------------------------------------------- 拼图 */
    puzzle(ch, owned) {
      const img = this.artOf(ch);
      const { piecesPerChapter, columns, rows } = G.puzzle;
      const colStep = columns > 1 ? 100 / (columns - 1) : 0;
      const rowStep = rows > 1 ? 100 / (rows - 1) : 0;
      const cells = Array.from({ length: piecesPerChapter }, (_, i) => {
        if (i >= owned) return `<div class="puzzle-cell">${this.icon('lock')}</div>`;
        const pos = `${(i % columns) * colStep}% ${Math.floor(i / columns) * rowStep}%`;
        return `<div class="puzzle-cell owned" data-slot="${i}"
          style="background-image:url(${img});background-position:${pos}"></div>`;
      });
      return `<div class="puzzle-grid" role="img"
        aria-label="${CHAPTERS[ch - 1].name}已收集 ${owned} 块，共 ${piecesPerChapter} 块">${cells.join('')}</div>`;
    },

    /* ---------------------------------------------------------- 首页：藏宝地图 */
    home() {
      const cur = Save.currentChapter();
      const curCleared = Save.chapterCleared(cur);
      const curLevel = Save.currentLevel(cur);
      const ch = CHAPTERS[cur - 1];

      const worldId = Math.min(this.mapWorld ?? ch.worldId, ch.worldId);
      const world = G.board.worlds[worldId - 1];
      const nodes = CHAPTERS.filter(c => c.worldId === worldId).map((c, i) => {
        const unlocked = Save.chapterUnlocked(c.id);
        const isCurrent = c.id === cur;
        const cleared = Save.chapterCleared(c.id);
        const stars = Save.chapterStars(c.id);
        const cls = 'map-node node-' + (i + 1) +
          (isCurrent ? ' current' : unlocked ? ' cleared' : ' locked');

        const medal = isCurrent
          ? `<img src="skin/assets/icons/compass.svg" alt="">`
          : `<img src="${this.art(c.id - 1)}" alt="">` +
            (unlocked ? '' : `<i class="seal">${this.icon('lock')}</i>`);

        const label = isCurrent
          ? `<b>${c.name}</b><small>${cleared} / ${R.levelsPerChapter} 幕</small>`
          : unlocked
            ? `<b>${c.name}</b><small class="stars-mini">${'★'.repeat(Math.max(1, Math.round(stars / R.maxStars)))}</small>`
            : `<b>${c.name}</b>`;

        const aria = `${c.name}，${isCurrent ? cleared + ' / ' + R.levelsPerChapter + ' 幕' : unlocked ? '已通关' : '未解锁'}`;
        return `<button class="${cls}" ${unlocked ? `data-action="levels" data-chapter="${c.id}"` : 'disabled'}
          aria-label="${aria}"><span class="medallion">${medal}</span>${label}</button>`;
      }).join('');

      return `<section class="world" aria-label="藏宝地图">
        <div class="world-map" role="img" aria-label="六座小岛由航线串联"></div>
        <div class="world-inventory">${this.inventory()}</div>
        <div class="game-title">
          <p>ＭＵＬＴＩＲＵＳＨ</p>
          <h1>${worldId >= G.difficulty.division.startWorld ? '乘除竞速赛' : '乘法竞速赛'}</h1>
          <div class="chapter-navigation">
            ${worldId > 1 ? `<button data-action="map-world" data-world="${worldId - 1}" aria-label="上一章地图">‹</button>` : ''}
            <span>${world.title}</span>
            ${worldId < ch.worldId ? `<button data-action="map-world" data-world="${worldId + 1}" aria-label="下一章地图">›</button>` : ''}
          </div>
        </div>
        <div class="waypoints">${nodes}</div>
        <div class="expedition">
          <button class="button primary expedition-button" data-action="continue">
            <span>${Save.totalPieces() ? '继续探险' : '开始探险'}<small>${ch.name} · 第 ${curLevel} 幕</small></span>
            ${this.icon('arrow')}
          </button>
          <nav class="game-dock" aria-label="探险记录">
            <button data-screen="album">${this.icon('puzzle')}<span>拼图</span></button>
            <button aria-disabled="true" data-action="unavailable">${this.icon('book')}<span>错题本</span></button>
            <button aria-disabled="true" data-action="unavailable">${this.icon('chart')}<span>统计</span></button>
          </nav>
        </div>
      </section>`;
    },

    /* ---------------------------------------------------------- 答题 */
    play() {
      const g = Game;
      const ch = CHAPTERS[g.ch - 1];
      const q = g.questions[g.index];
      const dividing = q.operation === 'divide';
      const count = g.level.n;
      const limit = g.level.qTime;
      const score = g.rhythm.answerCoins + g.rhythm.comboCoins;

      const dots = Array.from({ length: count }, (_, i) =>
        `<i class="dot ${i < g.index ? 'done' : i === g.index ? 'current' : ''}"></i>`).join('');

      const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'delete', '0', 'ok']
        .map((k) => {
          if (k === 'delete') return `<button class="key delete" data-key="delete" aria-label="删除一位">${this.icon('delete')}</button>`;
          if (k === 'ok') return `<button class="key ok" data-key="ok" aria-label="确认答案" disabled>${this.icon('check')}<span>确认</span></button>`;
          return `<button class="key" data-key="${k}">${k}</button>`;
        }).join('');

      return `<section class="game" aria-label="答题">
        ${this.crumb(`${ch.name} <span aria-hidden="true">/</span> <b>第 ${g.lv} 幕</b>`, 'leave',
          `<span class="play-score" aria-label="本幕暂计 ${score} 金币">${this.icon('coin')}<b>${score}</b></span>`)}
        <div class="play-panel panel" data-locked="true">
          <div class="play-head">
            <div class="question-index">
              <b>第 ${g.index + 1} 题 / 共 ${count} 题</b>
              <small>极致 ≤ ${(G.scoring.grades.perfect.maxMs / 1000).toFixed(1)} 秒</small>
            </div>
            <div class="timer-zone" data-grade="perfect" data-urgent="false">
              <div class="timer-block">${this.icon('clock')}<b><span id="time">${f2(limit)}</span><span class="units"> s</span></b></div>
              <span class="timer-label">本题剩余</span>
            </div>
          </div>
          <div class="time-track" data-grade="perfect" aria-hidden="true"><i style="transform:scaleX(1)"></i></div>
          <div class="play-body">
            <div class="problem">
              <h1 class="equation" aria-label="${q.a} ${dividing ? '除以' : '乘以'} ${q.b} 等于多少">
                <span>${q.a}</span><span class="operator">${dividing ? '÷' : '×'}</span><span>${q.b}</span><span class="operator">=</span><span class="qm">?</span>
              </h1>
              <output class="answer" aria-label="已输入答案"></output>
              <div class="feedback-line" role="status">输入答案，点确认</div>
            </div>
            <div class="keypad" role="group" aria-label="数字键盘">${keys}</div>
          </div>
          <div class="play-foot">
            <div class="dots" aria-hidden="true">${dots}</div>
            <div class="combo" hidden></div>
          </div>
        </div>
        <p class="keyboard-tip">${this.icon('keyboard')}数字键输入 · Enter / 空格确认 · Backspace 删除</p>
      </section>`;
    },

    /* ---------------------------------------------------------- 结算 */
    result() {
      const r = Game.result;
      const ch = CHAPTERS[Game.ch - 1];
      const success = r.success;
      const missed = r.byTimeout;

      const title = success ? '闯关成功！' : missed ? '时间到了' : '再试一次';
      const subtitle = success
        ? r.stars === R.maxStars ? '全幕极致，拿下第四颗星！' : r.stars === R.regularMaxStars ? '拿下三星！全幕极致可得第四颗星。' : `三星需要 ${r.threeStarTarget} 金币积分。`
        : missed
          ? '这题还没确认，看看答案再试一次。'
          : '离通关又近了一步，看看这道题。';

      const stars = Array.from({ length: R.maxStars }, (_, i) =>
        i < r.stars
          ? `<img class="${i === R.regularMaxStars ? 'bonus-star' : ''}" src="skin/assets/icons/reward-star.svg" alt="">`
          : this.icon('star', 'off')).join('');

      const stats = (success ? [
        [r.score, '金币积分'],
        [r.bestCombo ? `×${r.bestCombo}` : '—', '最高连击'],
        [r.answerCoins, '答题金币'],
        [`+${r.comboCoins}`, '连击加成'],
      ] : [
        [`${r.correct} / ${r.count}`, '答对 / 已挑战'],
        [`${f2(r.time / 1000)} s`, '累计用时'],
        [`${f2(r.average / 1000)} s`, '平均每题'],
        [r.fastest ? `${f2(r.fastest / 1000)} s` : '—', '最快一题'],
      ]).map(([v, l]) => `<div><b>${v}</b><small>${l}</small></div>`).join('');

      // 首通时拼图先按"尚未点亮新碎片"渲染，交给飞入动画补齐
      const ownedNow = Save.chapterCleared(Game.ch);
      const owned = success && r.first ? Math.max(0, ownedNow - 1) : ownedNow;

      const reward = success
        ? `<div class="reward-top">
             <h2 class="reward-title">${ch.name}拼图</h2>
             <span class="kicker">${owned} / ${R.piecesPerChapter} 块</span>
           </div>
           ${this.puzzle(Game.ch, owned)}
           <div class="reward-tags">
             ${r.first ? `<span>${this.icon('puzzle')}新拼图 +1</span>` : ''}
             <span>${this.icon('coin')}入账金币 +${r.coins}</span>
             ${r.firstClearBonus ? `<span>首通 +${r.firstClearBonus}</span>` : ''}
             ${r.perfectBonus ? `<span>四星奖励 +${r.perfectBonus}</span>` : ''}
           </div>`
        : `<div class="reward-top"><h2 class="reward-title">这题的正确答案</h2></div>
           <div class="review">
             <strong>${r.pair[0]} ${r.operation === 'divide' ? '÷' : '×'} ${r.pair[1]} = <b>${r.answer}</b></strong>
             <p>${missed ? '你的作答：未提交' : `你输入了 ${r.entry}`}</p>
           </div>`;

      const nextLabel = success && Game.lv === R.levelsPerChapter ? '返回地图' : success ? '下一幕' : '再来一次';
      const nextAction = success && Game.lv === R.levelsPerChapter ? 'data-screen="home"' :
        `data-action="${success ? 'next' : 'retry'}"`;

      return `<section class="game">
        ${this.crumb(`${ch.name} <span aria-hidden="true">/</span> <b>第 ${Game.lv} 幕</b>`)}
        <div class="result-panel panel" data-outcome="${success ? 'success' : 'retry'}">
          <div class="result-copy">
            ${success
              ? `<div class="result-stars" aria-label="获得 ${r.stars} 星">${stars}</div>`
              : `<p class="kicker">${this.icon('route')}闯关回顾</p>`}
            <h1>${title}</h1>
            <p class="message">${subtitle}</p>
            <div class="stat-grid">${stats}</div>
            <div class="result-buttons">
              <button class="button secondary" ${success ? 'data-action="retry">再玩本幕' : 'data-screen="home">返回地图'}</button>
              <button class="button primary" ${nextAction}>${nextLabel}${this.icon('arrow')}</button>
            </div>
          </div>
          <aside class="reward-pane">${reward}</aside>
        </div>
      </section>`;
    },

    /* ---------------------------------------------------------- 收集册 */
    album() {
      const cards = CHAPTERS.map((c) => {
        const owned = Save.chapterCleared(c.id);
        return `<article class="album-card panel" data-chapter="${c.id}">
          ${this.puzzle(c.id, owned)}
          <div class="caption"><b>${c.name}</b><small>第 ${c.worldId} 章 · ${owned === R.piecesPerChapter ? '已集齐' : owned + ' / ' + R.piecesPerChapter}</small></div>
        </article>`;
      }).join('');

      return `<section class="album-page">
        ${this.crumb('<b>探险记录</b>')}
        <div class="album-heading">
          <div><h1>拼图收集册</h1><p>每一幕首次通过，点亮一块拼图；集齐 ${R.piecesPerChapter} 块拼成这一节的藏宝图。</p></div>
          ${this.inventory()}
        </div>
        <div class="album-grid">${cards}</div>
      </section>`;
    },

    /* ---------------------------------------------------------- 路由 */
    show(route, { focus = true } = {}) {
      if (this.route === 'play' && route !== 'play') {
        this.clearHit();
        SFX.stopHit();
      }
      this.route = route;
      document.body.dataset.screen = route;
      const render = { home: () => this.home(), play: () => this.play(), result: () => this.result(), album: () => this.album() };
      screenEl.innerHTML = (render[route] || render.home)();
      if (route === 'play') {
        this.updateAnswer();
        this.updateRhythm(false);
        if (this.hit) this.renderHit();
      }
      if (focus) {
        window.scrollTo(0, 0);
        screenEl.focus({ preventScroll: true });
      }
    },

    /* ---------------------------------------------------------- 答题页局部更新 */
    animateQuestion() {
      const eq = $('.equation');
      if (eq && !reduced()) eq.classList.add('motion-question');
    },

    setClock(remainMs, frac, urgent, grade) {
      const t = $('#time');
      if (t) t.textContent = f2(remainMs / 1000);

      const bar = $('.time-track i');
      if (bar) bar.style.transform = `scaleX(${Math.max(0, Math.min(1, frac))})`;

      const zone = $('.timer-zone');
      const track = $('.time-track');
      const label = $('.timer-label');

      if (zone && zone.dataset.urgent !== String(urgent)) {
        zone.dataset.urgent = String(urgent);
        if (urgent && !reduced()) {
          zone.classList.remove('motion-urgent');
          void zone.offsetWidth;
          zone.classList.add('motion-urgent');
        }
      }
      if (zone && zone.dataset.grade !== grade) zone.dataset.grade = grade;
      if (track && track.dataset.grade !== grade) track.dataset.grade = grade;
      if (track) track.dataset.urgent = String(urgent);
      if (label) label.textContent = urgent ? '快到时间了' : '本题剩余';
    },

    updateAnswer() {
      const out = $('.answer');
      if (out) out.textContent = Input.buffer;
      const ok = $('.key.ok');
      if (ok) ok.disabled = Input.locked || !Input.buffer;
    },

    hit: null,
    hitTimer: 0,

    showHit(effect) {
      clearTimeout(this.hitTimer);
      this.hit = { effect, start: performance.now() };
      this.renderHit();
      this.hitTimer = setTimeout(() => this.clearHit(), effect.duration);
    },

    renderHit() {
      // 切题会重建答题面板。用负延迟接续上一题动画，避免重新弹出。
      const { effect, start } = this.hit;
      const panel = $('.problem');
      const line = $('.feedback-line');
      panel.dataset.hit = effect.kind;
      panel.style.setProperty('--hit-bg', effect.background);
      panel.style.setProperty('--hit-ink', effect.ink);
      panel.style.setProperty('--hit-accent', effect.accent);
      panel.style.setProperty('--hit-duration', effect.duration + 'ms');
      panel.style.setProperty('--hit-offset', (start - performance.now()) + 'ms');
      line.innerHTML = `<span class="hit-badge">${this.icon(effect.icon)}${effect.title}
        <span class="hit-coins">${this.icon('coin')}+${effect.hitCoins}</span></span>`;
    },

    clearHit() {
      if (!this.hit) return;
      clearTimeout(this.hitTimer);
      this.hit = null;
      const panel = $('.problem');
      if (panel) delete panel.dataset.hit;
      const line = $('.feedback-line');
      if (line) line.textContent = '输入答案，点确认';
    },

    setAnswerState(state, correctAnswer, grade) {
      const out = $('.answer');
      const line = $('.feedback-line');
      if (out) {
        out.dataset.state = state;
        if (grade) out.dataset.grade = grade;
        if (!reduced()) {
          out.classList.remove('motion-correct', 'motion-wrong', 'motion-timeout');
          void out.offsetWidth;
          out.classList.add(state === 'correct' ? 'motion-correct' : state === 'wrong' ? 'motion-wrong' : 'motion-timeout');
        }
      }
      if (!line) return;
      line.dataset.state = state;
      if (grade) line.dataset.grade = grade;
      else if (state === 'wrong') line.textContent = `正确答案是 ${correctAnswer}`;
      else if (state === 'timeout') line.textContent = `时间到 · 正确答案是 ${correctAnswer}`;
    },

    lockPanel() {
      const panel = $('.play-panel');
      if (panel) panel.dataset.locked = 'true';
      const ok = $('.key.ok');
      if (ok) ok.disabled = true;
    },

    pressKey(key) {
      const btn = $(`.key[data-key="${key}"]`);
      if (!btn) return;
      btn.classList.remove('motion-key');
      void btn.offsetWidth;
      if (!reduced()) btn.classList.add('motion-key');
      if (key === 'ok') btn.disabled = true;
    },

    markDot(index) {
      const dot = $$('.dots .dot')[index];
      if (dot) { dot.classList.remove('current'); dot.classList.add('done'); }
    },

    updateRhythm(animate = true) {
      const rhythm = Game.rhythm;
      const score = rhythm.answerCoins + rhythm.comboCoins;
      const scoreEl = $('.play-score');
      if (scoreEl) {
        scoreEl.querySelector('b').textContent = score;
        scoreEl.setAttribute('aria-label', `本幕暂计 ${score} 金币`);
      }

      const el = $('.combo');
      if (!el) return;
      el.hidden = rhythm.combo < 2;
      if (el.hidden) return;
      const perfect = rhythm.perfectCombo >= 2;
      el.dataset.perfect = String(perfect);
      el.innerHTML = `${this.icon(perfect ? 'star' : 'flame')}连击 ×${rhythm.combo}${perfect ? ` · 极致 ×${rhythm.perfectCombo}` : ''}`;
      if (animate && !reduced()) el.classList.add('motion-combo');
    },

    animateStars() {
      const stars = $('.result-stars');
      if (!stars) return;
      if (reduced()) return;
      stars.classList.add('motion-stars');
    },

    /** 首通：碎片从结算区飞入拼图格，落位后显示插画 */
    async flyPuzzlePiece() {
      const pane = $('.reward-pane');
      const grid = pane && pane.querySelector('.puzzle-grid');
      if (!grid) return;

      const owned = Save.chapterCleared(Game.ch);
      const slotIndex = Math.min(R.piecesPerChapter - 1, Math.max(0, owned - 1));
      const slot = grid.querySelector(`[data-slot="${slotIndex}"]`) || grid.querySelector('.puzzle-cell:not(.owned)');
      if (!slot) return;

      // 起点：奖励区标题旁
      const title = pane.querySelector('.reward-title');
      const origin = title || pane;
      Juice.piece();
      await Juice.flyPiece(origin, slot, this.artOf(Game.ch));

      const { columns, rows } = G.puzzle;
      const colStep = columns > 1 ? 100 / (columns - 1) : 0;
      const rowStep = rows > 1 ? 100 / (rows - 1) : 0;
      slot.classList.add('owned');
      slot.style.backgroundImage = `url(${this.artOf(Game.ch)})`;
      slot.style.backgroundPosition = `${(slotIndex % columns) * colStep}% ${Math.floor(slotIndex / columns) * rowStep}%`;
    },

    async puzzleComplete() {
      Juice.puzzleDone();
      Juice.confetti($('.result-panel'), 60);
      const card = $(`.album-card[data-chapter="${Game.ch}"]`);
      if (card) card.classList.add('unlock-flash');
      notify('🏆 藏宝图已集齐');
    },

    /* ---------------------------------------------------------- 选幕层 */
    showLevels(chId) {
      const ch = CHAPTERS[chId - 1];
      const rows = Difficulty.LEVELS.map(({ id }) => {
        const lv = R.levelForSection(chId, id);
        const unlocked = Save.levelUnlocked(chId, lv.id);
        const res = Save.levelResult(chId, lv.id);
        const stars = res?.stars || 0;
        const isCurrent = unlocked && stars === 0;

        const marks = stars
          ? `<span class="visually-hidden">已获 ${stars} 星</span>` + Array.from({ length: R.maxStars }, (_, i) => this.icon('star', i >= stars ? 'off' : i === R.regularMaxStars ? 'bonus-star' : '')).join('')
          : isCurrent ? this.icon('arrow') : `<span class="visually-hidden">未解锁</span>${this.icon('lock')}`;

        return `<button class="level" ${isCurrent ? 'aria-current="step" ' : ''}
          ${unlocked ? `data-level="${lv.id}" data-chapter="${chId}"` : 'disabled'}>
          <span class="index">${lv.id}</span>
          <span><b>第 ${lv.id} 幕</b><small>${lv.n} 题 · 每题 ${f2(lv.qTime)} 秒</small></span>
          <span class="marks ${stars ? 'stars' : ''}">${marks}</span>
        </button>`;
      }).join('');

      openDialog(`<header class="dialog-head">
        <img src="${this.art(chId - 1)}" alt="">
        <div><h2 id="dialogHeading">${ch.name}</h2><p>${ch.poem}</p></div>
        ${closeButton()}
      </header>
      <div class="rhythm-guide">
        <b>${Object.values(G.scoring.grades).filter((grade) => Number.isFinite(grade.maxMs))
          .map((grade) => `${grade.label} ≤ ${(grade.maxMs / 1000).toFixed(1)} 秒`).join(' · ')}</b>
        <span>优秀及以上触发连击 · 全幕极致可得四星</span>
      </div>
      <div class="levels">${rows}</div>`);
    },

    /* ---------------------------------------------------------- 离开确认层 */
    showLeave() {
      if (this.route !== 'play' || (Game.locked && Input.armed)) return;
      Game.pause();
      openDialog(`<header class="dialog-head">
        <h2 id="dialogHeading">离开这次挑战？</h2>${closeButton()}
      </header>
      <p class="dialog-copy">这次作答不会计入成绩，之前得到的奖励会保留。</p>
      <div class="dialog-actions">
        <button class="button secondary" data-action="close">继续答题</button>
        <button class="button primary" data-action="leave-home">返回地图</button>
      </div>`);
    },
  };

  /* ══════════════════════════════════════════════════════════════════
   *  动作与事件
   * ══════════════════════════════════════════════════════════════════ */
  const actions = {
    close: () => closeDialog(),
    'map-world': (el) => {
      const worldId = Number(el.dataset.world);
      if (!G.board.worlds[worldId - 1] || !Save.chapterUnlocked(R.sectionStart(worldId))) return;
      UI.mapWorld = worldId;
      UI.show('home', { focus: false });
    },

    levels: (el) => UI.showLevels(Number(el.dataset.chapter || Save.currentChapter())),

    continue: () => {
      const ch = Save.currentChapter();
      Game.start(ch, Save.currentLevel(ch));
    },

    leave: () => UI.showLeave(),

    'leave-home': () => {
      Game.stopTimer();
      Game.locked = true;
      clearTimeout(Game.pending);
      closeDialog();
      UI.show('home');
    },

    retry: () => Game.start(Game.ch, Game.lv),
    next: () => Game.start(Game.ch, Math.min(R.levelsPerChapter, Game.lv + 1)),

    unavailable: () => notify('这个功能还在开发中'),
  };

  function applySound(muted) {
    SFX.setEnabled(!muted);
    Save.data.settings.sound = !muted;
    Save.save();
    const btn = $('.sound');
    if (!btn) return;
    btn.innerHTML = UI.icon(muted ? 'mute' : 'sound');
    btn.setAttribute('aria-pressed', String(muted));
    btn.setAttribute('aria-label', muted ? '开启声音' : '关闭声音');
  }

  document.addEventListener('click', (event) => {
    const control = event.target.closest('[data-screen],[data-action],[data-key],[data-theme-mode],[data-level],.sound');
    if (!control) return;

    if (control.classList.contains('sound')) {
      applySound(!!SFX.enabled);
      notify(SFX.enabled ? '声音已开启' : '声音已关闭');
      Juice.btn();
      return;
    }

    if (control.dataset.themeMode) {
      Theme.apply(control.dataset.themeMode, true);
      const picker = $('.theme-picker');
      if (picker) picker.open = false;
      Juice.btn();
      return;
    }

    if (control.dataset.key) {
      event.preventDefault();
      if (control.dataset.key === 'delete') Input.backspace();
      else if (control.dataset.key === 'ok') Input.submit();
      else Input.digit(control.dataset.key);
      return;
    }

    if (control.dataset.level) {
      Juice.btn();
      closeDialog();
      const chId = Number(control.dataset.chapter || Save.currentChapter());
      setTimeout(() => Game.start(chId, Number(control.dataset.level)), 120);
      return;
    }

    if (control.dataset.screen) {
      event.preventDefault();
      Juice.btn();
      UI.show(control.dataset.screen);
      return;
    }

    if (control.dataset.action) {
      event.preventDefault();
      Juice.btn();
      actions[control.dataset.action]?.(control);
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      const picker = $('.theme-picker');
      if (picker && picker.open && !dialogEl.open) {
        picker.open = false;
        picker.querySelector('summary')?.focus();
        return;
      }
      if (dialogEl.open) return;   // dialog 自己处理
      if (UI.route === 'play') { event.preventDefault(); UI.showLeave(); return; }
    }

    if (dialogEl.open || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
    if (UI.route !== 'play') return;

    if (event.key === 'Enter' || event.key === ' ') {
      if (event.target.closest('a,summary,button:not(.key)')) return;
      event.preventDefault();
      Input.submit();
      return;
    }
    if (event.key === 'Backspace' || event.key === 'Delete') {
      event.preventDefault();
      Input.backspace();
      return;
    }
    if (/^[0-9]$/.test(event.key)) {
      event.preventDefault();
      Input.digit(event.key);
    }
  });

  dialogEl.addEventListener('click', (e) => { if (e.target === dialogEl) closeDialog(); });
  dialogEl.addEventListener('close', () => {
    if (dialogReturn?.isConnected) dialogReturn.focus();
    else screenEl.focus({ preventScroll: true });
    Game.resume();
  });

  /* 切到后台：暂停计时；回来时若在答题且无弹层则继续 */
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      SFX.stopHit();
      if (UI.route === 'play') Game.pause();
    } else if (UI.route === 'play' && !dialogEl.open) {
      Game.resume();
    }
  });

  Theme.media.addEventListener('change', () => {
    if (Theme.mode === 'auto') Theme.apply('auto', false);
  });

  /* ══════════════════════════════════════════════════════════════════
   *  启动
   * ══════════════════════════════════════════════════════════════════ */
  function boot() {
    Save.load();

    const fxCanvas = $('#fx');
    if (fxCanvas) FX.init(fxCanvas);

    // 支持 ?theme=day|night 直接预览（不影响已保存偏好）
    const forced = new URLSearchParams(location.search).get('theme');
    Theme.apply(forced || Save.data.settings.theme || 'auto', false);
    applySound(Save.data.settings.sound === false);

    SFX.preload();

    UI.show('home', { focus: false });

    // 移动端浏览器要求用户手势后才能出声
    const unlock = () => {
      SFX.preload();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });

    window.__MR = { Save, Game, UI, Input, Theme, Juice, FX, SFX };

    console.log('%c乘法竞速赛 v0.3 · 藏宝群岛', 'color:#98611f;font-weight:900;font-size:14px');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
