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

  /* ------------------------------------------------------------------
   *  音效 ID 语义表（从 Tower Bloxx 反编译 + 声学分析得出）
   *  ------------------------------------------------------------------
   *  id    时长     音高/特征            原始用途              MultiRush 用途
   *  ─────────────────────────────────────────────────────────────────────
   *  13   1.63s   B6 起，宽带冲击        成就 / 开始          答对（主）
   *  14   2.04s   E5→A2 长音            阳台块落地            —
   *  15   1.90s   401→1838Hz 上扫        —                   拼图碎片飞入
   *  16   4.78s   多段击打               —                   拼图集齐（全屏金光）
   *  17   1.63s   宽带→低频              —                   连击断裂（备用）
   *  18   0.98s   C#6 钟声              连击 ×1             连击 ×1
   *  19   0.93s   D#6 钟声              连击 ×2             连击 ×2
   *  20   0.93s   F6  钟声              连击 ×3             连击 ×3
   *  21   0.93s   F#6 钟声              连击 ×4             连击 ×4
   *  22   0.93s   G#6 钟声              连击 ×5             连击 ×5+
   *  23   0.93s   A3 低钟声             连击兜底             连击断裂
   *  24   4.04s   D5→A#3 下行琶音        —                   失败（下行）
   *  25   0.46s   中频 pop              城市点击 / 菜单按钮   按钮 / 金币
   *  26   1.67s   多脉冲                 —                   —
   *  27   7.52s   长音 1302Hz            —                   背景（未用）
   *  28   1.76s   中频长音              屋顶放置 = 塔完成     关卡通过
   *  29   1.21s   低频 boom              —                   星级揭晓
   *  30   7.01s   长环境音               —                   背景（未用）
   *  31   1.11s   噪声                   —                   抖动
   *  32   8.96s   长噪声                 —                   背景（未用）
   *  33   5.53s   高→低                  —                   背景（未用）
   *  34  13.33s   长音                   —                   背景（未用）
   *  35   2.88s   D4→C6 上升扫频         —                   极速答对 / 完美通过
   *  36   1.51s   中频冲击              方块撞击 / 倒塌      答错（主）
   *  37   0.46s   同 25                 屋顶生成             同 25
   *  38   2.83s   F#5→G#5 上行           —                   倒计时警告（上行）
   *  39   2.93s   F#5→F5 下行            —                   超时失败（下行）
   *  40   2.41s   F#5 稳定               —                   暂停
   *  41   0.19s   C#4 纯点击             —                   按键（极短）
   *  42   0.56s   低频重击              首次落地             错误落地 / 重击
   * ================================================================== */

  const SFX = {
    /* 语义别名 —— 代码里只用这些名字，不用裸数字 */
    ID: {
      CORRECT: 13,          // 答对
      PUZZLE_FLY: 15,       // 拼图碎片飞入
      PUZZLE_DONE: 16,      // 拼图集齐
      COMBO: [20, 21, 22, 23],  // 连击阶梯（原作 69→72→82→112Hz，音高递增）
      COMBO_BREAK: 23,      // 连击断裂
      FAIL: 24,             // 失败（下行）
      TAP: 25,              // 按钮 / 金币
      LEVEL_CLEAR: 28,      // 关卡通过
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
      const list = ids || Object.values(this.ID).flat().filter((v) => typeof v === 'number');
      const uniq = [...new Set(list)];
      for (const id of uniq) {
        if (this._cache.has(id)) continue;
        const a = new Audio(`${BASE}${id}.mp3`);
        a.preload = 'auto';
        a.load();
        this._cache.set(id, a);
      }
    },

    /* ---------------------------------------------------------- 播放 */
    /**
     * @param {number} id       音效 id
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
        const last = this._lastPlay.get(id) || 0;
        if (now - last < throttle) return;
        this._lastPlay.set(id, now);
      }

      const base = this._cache.get(id);
      if (!base) return;

      // 克隆节点以支持重叠播放
      const a = base.cloneNode();
      a.volume = Math.max(0, Math.min(1, this.volume * vol));
      a.playbackRate = rate;
      const p = a.play();
      if (p && p.catch) p.catch(() => {});
      // 播完自动释放
      a.addEventListener('ended', () => { a.src = ''; }, { once: true });
    },

    /* ---------------------------------------------------------- 连击阶梯 */
    /** 连击数 → 音高递增的钟声（1→20, 2→21, 3→22, 4+→23） */
    playCombo(combo) {
      const ladder = this.ID.COMBO;
      const idx = Math.min(ladder.length - 1, Math.max(0, combo - 1));
      // 原作规则：同一 id 已在播则从头重播，绝不叠加
      this.play(ladder[idx], { vol: 0.60 + Math.min(combo, 8) * 0.04, throttle: 90 });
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
      if (!v) this.stopMusic();
    },
    setVolume(v) {
      this.volume = Math.max(0, Math.min(1, v));
      if (this._music) this._music.volume = 0.32 * this.volume;
    },
  };

  global.SFX = SFX;
})(window);
