/* ============================================================================
 *  AUDIO — 音效引擎
 *  素材来源：Tower Bloxx Deluxe 3D（原始 13.wav … 42.wav，已转 96kbps 单声道 MP3）
 *
 *  为什么用 HTMLAudioElement 而不是 Web Audio：
 *    本作要能 file:// 双击直接打开，fetch + decodeAudioData 会被 CORS 拦，
 *    而 <audio> 元素不受此限制。代价是 ~15ms 延迟，对节奏游戏完全够用。
 * ==========================================================================*/
(function (global) {
  'use strict';

  const BASE = 'assets/audio/sfx/';
  const MUSIC_BASE = 'assets/audio/music/';

  const RHYTHM = ['normal', 'good', 'combo', 'perfect', 'miss', 'break', 'wrong', 'crown'];

  const SFX = {
    ID: {
      CORRECT: 13,          // 答对
      PUZZLE_FLY: 15,       // 拼图碎片飞入
      PUZZLE_DONE: 16,      // 拼图集齐
      COMBO: [20, 21, 22, 23],  // 连击阶梯（原作 69→72→82→112Hz，音高递增）
      COMBO_BREAK: 23,      // 连击断裂
      FAIL: 24,             // 失败（下行）
      TAP: 25,              // 按钮 / 金币
      LEVEL_CLEAR: 28,      // 幕通过
      STAR: 29,             // 星级揭晓
      PERFECT: 35,          // 极速 / 完美
      WRONG: 36,            // 答错
      COUNTDOWN: 38,        // 倒计时警告
      TIMEOUT: 39,          // 超时
      PAUSE: 40,            // 暂停
      KEY: 41,              // 按键（极短）
      THUD: 42,             // 重击
    },

    enabled: true,
    volume: 0.75,
    _cache: new Map(),
    _music: null,
    _musicId: null,
    _lastPlay: new Map(),   // 限流：同一音效最小间隔

    /* ---------------------------------------------------------- 预加载 */
    preload(ids) {
      const list = ids || Object.values(this.ID).flat().concat(RHYTHM);
      const uniq = [...new Set(list)];
      for (const id of uniq) {
        if (this._cache.has(id)) continue;
        const a = new Audio(typeof id === 'string' ? `app/assets/audio/rhythm/${id}.wav` : `${BASE}${id}.mp3`);
        a.preload = 'auto';
        a.load();
        this._cache.set(id, a);
      }
    },

    /* ---------------------------------------------------------- 播放 */
    /**
     * @param {number|string} id       音效 id
     * @param {object} [opt]
     * @param {number} [opt.vol]      音量倍率（相对全局）
     * @param {number} [opt.rate]     播放速率（1 = 原速，>1 更快更高）
     * @param {number} [opt.throttle] 最小间隔 ms，防同帧重复
     */
    play(id, opt = {}) {
      if (!this.enabled) return;
      const { vol = 1, rate = 1, throttle = 0 } = opt;

      if (throttle > 0) {
        const now = performance.now();
        const last = this._lastPlay.get(id) ?? -Infinity;
        if (now - last < throttle) return;
        this._lastPlay.set(id, now);
      }

      const base = this._cache.get(id);
      if (!base) return;

      base.currentTime = 0;
      base.volume = Math.max(0, Math.min(1, this.volume * vol));
      base.preservesPitch = false;
      base.playbackRate = rate;
      base.play().catch(() => {});
    },

    /* ---------------------------------------------------------- 连击阶梯 */
    /** 连击数 → 音高递增的钟声（1→20, 2→21, 3→22, 4+→23） */
    playCombo(combo) {
      const ladder = this.ID.COMBO;
      const idx = Math.min(ladder.length - 1, Math.max(0, combo - 1));
      // 原作规则：同一 id 已在播则从头重播，绝不叠加
      this.play(ladder[idx], { vol: 0.60 + Math.min(combo, 8) * 0.04, throttle: 90 });
    },

    playRhythm(grade, state) {
      if (grade === 'perfect' || grade === 'great') {
        this.play('combo', { vol: 0.68, rate: 2 ** (Math.min(state.combo - 1, 7) / 12) });
        if (grade === 'perfect') {
          this.play('perfect', { vol: state.perfectCombo >= 2 ? 0.7 : 0.42, rate: 1 + Math.min(state.perfectCombo - 1, 5) * 0.045 });
        }
      } else {
        this.play(grade, { vol: state.brokeCombo ? 0.38 : 0.6 });
        if (state.brokeCombo) this.play('break', { vol: 0.62 });
      }
    },

    /* ---------------------------------------------------------- 音乐 */
    playMusic(id = 9, opt = {}) {
      if (!this.enabled) return;
      if (this._musicId === id && this._music && !this._music.paused) return;
      this.stopMusic();
      const a = new Audio(`${MUSIC_BASE}${id}.mp3`);
      a.loop = true;
      a.volume = (opt.vol ?? 0.32) * this.volume;
      a.play().catch(() => {});
      this._music = a;
      this._musicId = id;
    },

    stopMusic() {
      if (this._music) {
        this._music.pause();
        this._music.src = '';
        this._music = null;
        this._musicId = null;
      }
    },

    duckMusic(on) {
      if (!this._music) return;
      this._music.volume = (on ? 0.08 : 0.32) * this.volume;
    },

    /* ---------------------------------------------------------- 设置 */
    setEnabled(v) {
      this.enabled = !!v;
      if (!v) {
        this.stopMusic();
        for (const audio of this._cache.values()) audio.pause();
      }
    },
    setVolume(v) {
      this.volume = Math.max(0, Math.min(1, v));
      if (this._music) this._music.volume = 0.32 * this.volume;
    },
  };

  global.SFX = SFX;
})(window);
