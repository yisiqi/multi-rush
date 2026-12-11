/* ============================================================================
 *  FX — 粒子与屏幕动效引擎
 *  零依赖 · Canvas 2D · 加法混合
 *
 *  设计原则（"爽感"的四个来源）：
 *    1. 预备动作  anticipation —— 先压后弹
 *    2. 跟随动作  follow-through —— 过冲后回弹
 *    3. 次级运动  secondary motion —— 粒子 / 拖尾 / 余波
 *    4. 顿帧      hit-stop —— 命中瞬间冻结 1~3 帧
 * ==========================================================================*/
(function (global) {
  'use strict';

  const TAU = Math.PI * 2;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const rndi = (a, b) => Math.floor(rnd(a, b + 1));
  const pick = (arr) => arr[(Math.random() * arr.length) | 0];
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
  const easeOutQuint = (t) => 1 - Math.pow(1 - t, 5);
  const easeOutBack = (t) => 1 + 2.7 * Math.pow(t - 1, 3) + 1.7 * Math.pow(t - 1, 2);

  /* ---------------------------------------------------------------- 状态 */
  let cv = null, ctx = null, W = 0, H = 0, dpr = 1;
  let running = false, last = 0;
  /** 深色底用加法混合发光；浅色底用普通混合，否则粒子会被冲淡 */
  let composite = 'lighter';

  const parts = [];   // 粒子
  const rings = [];   // 扩散光环
  const texts = [];   // 浮动文字
  const beams = [];   // 放射光线

  const MAX_PARTS = 900;

  /* ---------------------------------------------------------------- 初始化 */
  function init(canvas) {
    cv = canvas;
    ctx = cv.getContext('2d');
    resize();
    window.addEventListener('resize', resize);
  }

  function resize() {
    if (!cv) return;
    const r = cv.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = r.width || 1;
    H = r.height || 1;
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function kick() {
    if (running) return;
    running = true;
    last = performance.now();
    requestAnimationFrame(loop);
  }

  /* ---------------------------------------------------------------- 主循环 */
  function loop(t) {
    const dt = Math.min(64, t - last) / 1000;
    last = t;

    ctx.clearRect(0, 0, W, H);

    ctx.globalCompositeOperation = composite;
    stepParts(dt);
    stepRings(dt);
    stepBeams(dt);

    // 文字用普通混合，保证可读
    ctx.globalCompositeOperation = 'source-over';
    stepTexts(dt);

    if (parts.length || rings.length || texts.length || beams.length) {
      requestAnimationFrame(loop);
    } else {
      running = false;
    }
  }

  /* ---------------------------------------------------------------- 粒子 */
  function stepParts(dt) {
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.age += dt;
      if (p.age >= p.life) { parts.splice(i, 1); continue; }

      const k = p.age / p.life;

      // 物理
      p.vx *= Math.pow(p.drag, dt * 60);
      p.vy *= Math.pow(p.drag, dt * 60);
      p.vy += p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;

      // 透明度：前 15% 淡入，后 40% 淡出
      let a = p.alpha;
      if (k < 0.15) a *= k / 0.15;
      else if (k > 0.6) a *= 1 - (k - 0.6) / 0.4;

      // 尺寸：弹出后收缩
      const s = p.size * (k < 0.2 ? easeOutBack(k / 0.2) : 1 - 0.55 * ((k - 0.2) / 0.8));

      ctx.save();
      ctx.globalAlpha = clamp(a, 0, 1);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      if (p.glow) { ctx.shadowBlur = p.size * 3; ctx.shadowColor = p.color; }

      const ss = Math.max(0.1, s);
      switch (p.shape) {
        case 'square':
          ctx.fillRect(-ss, -ss, ss * 2, ss * 2);
          break;
        case 'spark': {
          // 拖尾线段
          const len = ss * (2.5 + p.sparkLen);
          ctx.fillRect(-len, -ss * 0.35, len, ss * 0.7);
          break;
        }
        case 'star': {
          ctx.beginPath();
          for (let j = 0; j < 5; j++) {
            const a1 = (j * 2 * Math.PI) / 5 - Math.PI / 2;
            const a2 = a1 + Math.PI / 5;
            ctx.lineTo(Math.cos(a1) * ss * 1.6, Math.sin(a1) * ss * 1.6);
            ctx.lineTo(Math.cos(a2) * ss * 0.68, Math.sin(a2) * ss * 0.68);
          }
          ctx.closePath();
          ctx.fill();
          break;
        }
        case 'ring':
          ctx.strokeStyle = p.color;
          ctx.lineWidth = Math.max(0.6, ss * 0.45);
          ctx.beginPath();
          ctx.arc(0, 0, ss, 0, TAU);
          ctx.stroke();
          break;
        default:
          ctx.beginPath();
          ctx.arc(0, 0, ss, 0, TAU);
          ctx.fill();
      }
      ctx.restore();
    }
  }

  /* ---------------------------------------------------------------- 光环 */
  function stepRings(dt) {
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i];
      r.age += dt;
      if (r.age >= r.life) { rings.splice(i, 1); continue; }
      const k = r.age / r.life;
      const e = easeOutQuint(k);
      const rad = r.r0 + (r.r1 - r.r0) * e;
      const a = (1 - k) * r.alpha;

      ctx.save();
      ctx.globalAlpha = clamp(a, 0, 1);
      ctx.strokeStyle = r.color;
      ctx.lineWidth = Math.max(0.5, r.width * (1 - k * 0.8));
      if (r.glow) { ctx.shadowBlur = 24; ctx.shadowColor = r.color; }
      ctx.beginPath();
      ctx.arc(r.x, r.y, Math.max(0.1, rad), 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
  }

  /* ---------------------------------------------------------------- 放射线 */
  function stepBeams(dt) {
    for (let i = beams.length - 1; i >= 0; i--) {
      const b = beams[i];
      b.age += dt;
      if (b.age >= b.life) { beams.splice(i, 1); continue; }
      const k = b.age / b.life;
      const e = easeOutCubic(k);
      const a = (1 - k) * b.alpha;
      const r0 = b.r0 + (b.r1 - b.r0) * e;

      ctx.save();
      ctx.globalAlpha = clamp(a, 0, 1);
      ctx.translate(b.x, b.y);
      ctx.rotate(b.rot);
      ctx.strokeStyle = b.color;
      ctx.lineWidth = b.width * (1 - k);
      ctx.lineCap = 'round';
      if (b.glow) { ctx.shadowBlur = 18; ctx.shadowColor = b.color; }
      ctx.beginPath();
      ctx.moveTo(r0, 0);
      ctx.lineTo(r0 + b.len * (0.4 + 0.6 * e), 0);
      ctx.stroke();
      ctx.restore();
    }
  }

  /* ---------------------------------------------------------------- 文字 */
  function stepTexts(dt) {
    for (let i = texts.length - 1; i >= 0; i--) {
      const t = texts[i];
      t.age += dt;
      if (t.age >= t.life) { texts.splice(i, 1); continue; }
      const k = t.age / t.life;

      const y = t.y + t.vy * t.age + 0.5 * t.g * t.age * t.age;
      const x = t.x + t.vx * t.age;

      let sc;
      if (k < 0.18) sc = easeOutBack(k / 0.18) * t.scale;
      else sc = t.scale * (1 + 0.06 * Math.sin((k - 0.18) * 18));

      let a = 1;
      if (k > 0.65) a = 1 - (k - 0.65) / 0.35;

      ctx.save();
      ctx.globalAlpha = clamp(a, 0, 1);
      ctx.translate(x, y);
      ctx.scale(sc, sc);
      ctx.font = `900 ${t.size}px "PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // 描边 + 填充（保证任何背景都可读）
      ctx.lineJoin = 'round';
      ctx.lineWidth = t.strokeW;
      ctx.strokeStyle = t.stroke || 'rgba(8,10,28,.92)';
      ctx.strokeText(t.str, 0, 0);

      if (t.glow) { ctx.shadowBlur = 22; ctx.shadowColor = t.glowColor || t.color; }
      ctx.fillStyle = t.color;
      ctx.fillText(t.str, 0, 0);
      ctx.restore();
    }
  }

  /* ================================================================ 公共 API */
  const FX = {
    init, resize,

    /** 主题切换：day → source-over，night → lighter */
    setTheme(name) {
      composite = name === 'day' ? 'source-over' : 'lighter';
    },

    /** 粒子迸发 */
    burst(x, y, o = {}) {
      const {
        count = 18,
        colors = ['#ffd970', '#fff6cc', '#ff9f43'],
        speed = [120, 380],
        spread = [0, TAU],
        gravity = 720,
        size = [1.8, 4.6],
        life = [0.42, 0.95],
        shape = 'circle',
        drag = 0.965,
        glow = true,
        alpha = 1,
      } = o;

      const room = MAX_PARTS - parts.length;
      const n = Math.min(count, Math.max(0, room));

      for (let i = 0; i < n; i++) {
        const ang = rnd(spread[0], spread[1]);
        const sp = rnd(speed[0], speed[1]);
        parts.push({
          x, y,
          vx: Math.cos(ang) * sp,
          vy: Math.sin(ang) * sp,
          g: gravity,
          drag,
          size: rnd(size[0], size[1]),
          life: rnd(life[0], life[1]),
          age: 0,
          color: pick(colors),
          shape,
          glow,
          alpha,
          sparkLen: rnd(0.4, 1.8),
          rot: rnd(0, TAU),
          vr: rnd(-9, 9),
        });
      }
      kick();
    },

    /** 扩散光环 */
    ring(x, y, o = {}) {
      const {
        r0 = 8, r1 = 120, life = 0.55,
        color = '#ffd970', width = 4, alpha = 0.9, glow = true,
      } = o;
      rings.push({ x, y, r0, r1, life, age: 0, color, width, alpha, glow });
      kick();
    },

    /** 放射光线 */
    beam(x, y, o = {}) {
      const {
        count = 8, rot = 0, r0 = 10, r1 = 70, len = 60,
        life = 0.45, color = '#fff6cc', width = 3, alpha = 0.9, glow = true,
      } = o;
      for (let i = 0; i < count; i++) {
        beams.push({
          x, y, rot: rot + (i / count) * TAU + rnd(-0.08, 0.08),
          r0, r1, len, life: life * rnd(0.8, 1.2), age: 0,
          color, width, alpha, glow,
        });
      }
      kick();
    },

    /** 浮动文字 */
    text(x, y, str, o = {}) {
      const {
        size = 34, color = '#ffd970', scale = 1,
        vy = -110, vx = 0, g = 210, life = 0.95,
        stroke, strokeW = 5, glow = true, glowColor,
      } = o;
      texts.push({
        x, y, str, size, color, scale, vy, vx, g, life, age: 0,
        stroke, strokeW, glow, glowColor,
      });
      kick();
    },

    /** 彩带（关卡通过 / 拼图集齐） */
    confetti(o = {}) {
      const {
        count = 90,
        colors = ['#ffd970', '#ff9f43', '#4dd0e1', '#a78bfa', '#4ade80', '#fb7185'],
        x = W / 2, y = -20, spreadX = W,
        speed = [180, 460], gravity = 900,
      } = o;
      for (let i = 0; i < count; i++) {
        const ang = rnd(Math.PI * 0.15, Math.PI * 0.85);
        const sp = rnd(speed[0], speed[1]);
        parts.push({
          x: x + rnd(-spreadX / 2, spreadX / 2),
          y: y + rnd(-30, 30),
          vx: Math.cos(ang) * sp * rnd(-0.7, 0.7),
          vy: Math.sin(ang) * sp,
          g: gravity, drag: 0.99,
          size: rnd(2.4, 5.2),
          life: rnd(1.6, 3.2), age: 0,
          color: pick(colors),
          shape: Math.random() < 0.5 ? 'square' : 'spark',
          glow: false, alpha: 0.95,
          sparkLen: rnd(0.6, 2.2),
          rot: rnd(0, TAU), vr: rnd(-14, 14),
        });
      }
      kick();
    },

    /** 屏幕震动（对 DOM 元素） */
    shake(el, intensity = 10, duration = 380) {
      if (!el) return;
      if (el._fxShakeRAF) cancelAnimationFrame(el._fxShakeRAF);
      const t0 = performance.now();
      const tick = (now) => {
        const k = (now - t0) / duration;
        if (k >= 1) {
          el.style.transform = '';
          el._fxShakeRAF = 0;
          return;
        }
        const decay = Math.pow(1 - k, 2.4);
        const amp = intensity * decay;
        const x = Math.sin(now * 0.085) * amp;
        const y = Math.cos(now * 0.11) * amp * 0.7;
        const r = Math.sin(now * 0.06) * amp * 0.06;
        el.style.transform = `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0) rotate(${r.toFixed(3)}deg)`;
        el._fxShakeRAF = requestAnimationFrame(tick);
      };
      el._fxShakeRAF = requestAnimationFrame(tick);
    },

    /** 全屏闪光 */
    flash(el, color = 'rgba(255,255,255,.85)', duration = 320) {
      if (!el) return;
      el.style.transition = 'none';
      el.style.background = color;
      el.style.opacity = '1';
      requestAnimationFrame(() => {
        el.style.transition = `opacity ${duration}ms cubic-bezier(.2,.9,.3,1)`;
        el.style.opacity = '0';
      });
    },

    /** CSS 关键帧播放（自动清理） */
    play(el, cls, ms) {
      if (!el) return Promise.resolve();
      el.classList.remove(cls);
      void el.offsetWidth; // 强制重排以重启动画
      el.classList.add(cls);
      return new Promise((res) => setTimeout(() => { el.classList.remove(cls); res(); }, ms));
    },

    /** 顿帧：冻结主线程若干毫秒（用于命中瞬间） */
    hitStop(ms = 45) {
      const end = performance.now() + ms;
      while (performance.now() < end) { /* 忙等，极短 */ }
    },

    /** 清空所有粒子 */
    clear() {
      parts.length = rings.length = texts.length = beams.length = 0;
      if (ctx) ctx.clearRect(0, 0, W, H);
    },

    /** 把屏幕坐标转成 canvas 局部坐标 */
    toLocal(el) {
      if (!cv || !el) return { x: W / 2, y: H / 2 };
      const a = el.getBoundingClientRect();
      const b = cv.getBoundingClientRect();
      return { x: a.left - b.left + a.width / 2, y: a.top - b.top + a.height / 2 };
    },

    get size() { return { w: W, h: H }; },
  };

  global.FX = FX;
})(window);
