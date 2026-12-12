/* Offline interaction prototype. The shipped game and its save data are separate. */
const $ = (selector, scope = document) => scope.querySelector(selector);
const screen = $('#screen');
const dialog = $('#dialog');
const query = new URLSearchParams(location.search);
const darkPreference = matchMedia('(prefers-color-scheme: dark)');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const themes = ['auto', 'day', 'night'];
const chapters = [
  ['星空罗盘', '北极星下，指针指向归途', '01-compass'],
  ['深海宝箱', '沉船之底，锁孔藏着潮声', '02-ocean'],
  ['沙漠金字塔', '黄沙之下，法老数着星辰', '03-pyramid'],
  ['丛林图腾', '藤蔓缠绕，古老的低语', '04-jungle'],
  ['火山熔炉', '烈焰之中，锻造者未眠', '05-volcano'],
  ['极地冰川', '极光尽头，时间被冻结', '06-glacier'],
];
const levels = [[10, 7], [12, 6.5], [12, 5.5], [15, 4.5], [15, 4], [18, 3.5]];
const samples = [[4, 7], [6, 3], [5, 9], [7, 8], [9, 3], [8, 8], [6, 7], [5, 8], [7, 7], [8, 9], [6, 6], [7, 9], [6, 8], [4, 9], [5, 6], [8, 5], [9, 9], [7, 6]];
const beginner = [[2, 4], [3, 5], [1, 3], [4, 4], [3, 2], [5, 5], [4, 5], [3, 3], [2, 5], [1, 5]];
const state = {
  route: 'home', outcome: 'success', reason: 'wrong', dialogReturn: null, level: 3, index: 3,
  entry: '', status: '', combo: 3, seconds: 3.82, comboSeconds: 8.3, locked: false,
  deadline: 0, comboDeadline: 0, timer: 0, pending: 0, attemptTimes: [], snapshot: false,
  cleared: 2, coins: 240, stars: 6, result: null,
};
function readPreference(key, fallback) {
  try { return localStorage.getItem('multirush-design-' + key) ?? fallback; }
  catch { return fallback; }
}
function writePreference(key, value) {
  try { localStorage.setItem('multirush-design-' + key, value); }
  catch { /* Preferences still work for this open preview. */ }
}
function icon(name, classes = '') {
  return '<svg class="icon ' + classes + '" aria-hidden="true" focusable="false"><use href="#' + name + '"></use></svg>';
}
function asset(index) { return 'assets/chapters/' + chapters[index][2] + '.svg'; }
function applyTheme(mode, persist = false) {
  state.theme = themes.includes(mode) ? mode : 'auto';
  const actual = state.theme === 'auto' ? (darkPreference.matches ? 'night' : 'day') : state.theme;
  document.documentElement.dataset.theme = actual;
  $('#themeIcon').innerHTML = icon(actual === 'day' ? 'sun' : 'moon');
  $('meta[name="theme-color"]').content = actual === 'day' ? '#f1f1e7' : '#101e2c';
  document.querySelectorAll('[data-theme-mode]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.themeMode === state.theme));
  });
  if (persist) writePreference('theme', state.theme);
}
function applySound(muted) {
  state.muted = muted;
  const button = $('.sound');
  button.innerHTML = icon(muted ? 'mute' : 'sound');
  button.setAttribute('aria-pressed', String(muted));
  button.setAttribute('aria-label', muted ? '开启声音' : '关闭声音');
}
function notify(message) {
  const toast = $('#toast');
  toast.textContent = message;
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => { toast.textContent = ''; }, 1700);
}
function mapNodes() {
  return chapters.map(([name], index) => {
    const current = index === 0;
    return '<button class="map-node node-' + (index + 1) + (current ? ' current' : ' locked') +
      '" ' + (current ? 'data-action="levels"' : 'disabled') + ' aria-label="' + name +
      (current ? '，' + state.cleared + ' / 6 幕' : '，未解锁') +
      '"><span class="medallion"><img src="' + (current ? 'assets/icons/compass.svg' : asset(index)) +
      '" alt="">' + (current ? '' : '<i class="seal">' + icon('lock') + '</i>') +
      '</span><b>' + name + '</b>' + (current ? '<small>' + state.cleared + ' / 6 幕</small>' : '') + '</button>';
  }).join('');
}
function inventory() {
  return '<div class="inventory"><span aria-label="金币 ' + state.coins + '">' + icon('coin') + state.coins +
    '</span><span aria-label="拼图 ' + state.cleared + ' / 36">' + icon('puzzle') + state.cleared +
    ' / 36</span><span aria-label="星星 ' + state.stars + '">' + icon('star') + state.stars + '</span></div>';
}
function home() {
  return '<section class="world" aria-label="藏宝地图"><div class="world-map" role="img" aria-label="六节藏宝地由航线串联"></div>' +
    '<div class="world-inventory">' + inventory() + '</div><div class="game-title"><p>ＭＵＬＴＩＲＵＳＨ</p>' +
    '<h1>乘法竞速赛</h1><span>第一章 · 藏宝群岛</span></div><div class="waypoints">' + mapNodes() + '</div>' +
    '<div class="expedition"><button class="button primary expedition-button" data-action="continue">' +
    '<span>' + (state.cleared ? '继续探险' : '开始探险') + '<small>星空罗盘 · 第 ' + Math.min(state.cleared + 1, 6) +
    ' 幕</small></span>' + icon('arrow') + '</button><nav class="game-dock" aria-label="探险记录">' +
    '<button data-screen="album">' + icon('puzzle') + '<span>拼图</span></button>' +
    '<button aria-disabled="true" data-action="unavailable">' + icon('book') + '<span>错题本</span></button>' +
    '<button aria-disabled="true" data-action="unavailable">' + icon('chart') + '<span>统计</span></button></nav></div></section>';
}
function crumb(label, action = '') {
  return '<div class="breadcrumb"><button class="icon-button" ' +
    (action ? 'data-action="' + action + '"' : 'data-screen="home"') +
    ' aria-label="' + (action ? '离开本幕' : '返回首页') + '">' + icon('back') +
    '</button><div class="breadcrumb-label">' + label + '</div></div>';
}
function levelPair() {
  if (state.level === 1) return beginner[state.index];
  if (state.level === 2 && state.index !== 3) {
    const [a, b] = samples[state.index];
    return [Math.min(a, 7), Math.min(b, 7)];
  }
  if (state.level === 2) return [7, 6];
  return samples[state.index];
}
function keypad() {
  return '<div class="keypad" role="group" aria-label="数字键盘">' +
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'delete', '0', 'ok'].map((key) => {
      if (key === 'delete') return '<button class="key delete" data-key="delete" aria-label="删除一位">' + icon('delete') + '</button>';
      if (key === 'ok') return '<button class="key ok" data-key="ok" aria-label="确认答案" disabled>' + icon('check') + '<span>确认</span></button>';
      return '<button class="key" data-key="' + key + '">' + key + '</button>';
    }).join('') + '</div>';
}
function play() {
  const [a, b] = levelPair();
  const [count, limit] = levels[state.level - 1];
  const dots = Array.from({ length: count }, (_, i) => '<i class="dot ' +
    (i < state.index ? 'done' : i === state.index ? 'current' : '') + '"></i>').join('');
  return '<section class="game" aria-label="答题">' + crumb('星空罗盘 <span aria-hidden="true">/</span> <b>第 ' + state.level + ' 幕</b>', 'leave') +
    '<div class="play-panel panel"><div class="play-head"><div class="question-index"><b>第 ' + (state.index + 1) +
    ' 题 / 共 ' + count + ' 题</b><small>每题 ' + limit.toFixed(1) + ' 秒</small></div>' +
    '<div class="timer-zone"><div class="timer-block">' + icon('clock') +
    '<b><span id="time"></span><span class="units"> s</span></b></div><span class="timer-label">本题剩余</span></div></div>' +
    '<div class="time-track" aria-hidden="true"><i></i></div><div class="play-body">' +
    '<div class="problem"><h1 class="equation" aria-label="' + a + ' 乘以 ' + b + ' 等于多少"><span>' + a +
    '</span><span class="operator">×</span><span>' + b + '</span><span class="operator">=</span><span class="qm">?</span></h1>' +
    '<output class="answer" aria-label="已输入答案"></output><div class="feedback-line" role="status">输入答案，点确认</div></div>' +
    keypad() + '</div><div class="play-foot"><div class="dots" aria-hidden="true">' + dots +
    '</div><div class="combo" ' + (state.combo >= 2 ? '' : 'hidden') + '>' + icon('flame') +
    '连击 ×<b>' + state.combo + '</b><div class="combo-track" aria-hidden="true"><i></i></div></div></div></div>' +
    '<p class="keyboard-tip">' + icon('keyboard') + '数字键输入 · Enter / 空格确认 · Backspace 删除</p></section>';
}
function puzzle(index, owned) {
  const cells = Array.from({ length: 6 }, (_, i) => {
    if (i >= owned) return '<div class="puzzle-cell">' + icon('lock') + '</div>';
    return '<div class="puzzle-cell owned" style="background-image:url(' + asset(index) +
      ');background-position:' + (i % 3) * 50 + '% ' + Math.floor(i / 3) * 100 + '%"></div>';
  });
  return '<div class="puzzle-grid" role="img" aria-label="' + chapters[index][0] + '已收集 ' + owned + ' 块，共 6 块">' + cells.join('') + '</div>';
}
function album() {
  return '<section class="album-page">' + crumb('<b>探险记录</b>') +
    '<div class="album-heading"><div><h1>拼图收集册</h1><p>每一幕首次通过，点亮一块拼图；集齐 6 块拼成这一节的藏宝图。</p></div>' +
    inventory() + '</div><div class="album-grid">' + chapters.map(([name], i) => {
      const owned = i === 0 ? state.cleared : 0;
      return '<article class="album-card panel">' + puzzle(i, owned) +
        '<div class="caption"><b>' + name + '</b><small>' + (owned === 6 ? '已集齐' : owned + ' / 6') + '</small></div></article>';
    }).join('') + '</div></section>';
}
function resultContent() {
  const success = state.outcome === 'success';
  const sample = success ? { stars: 3, time: 27.4, correct: 12, count: 12, average: 2.28, fastest: 1.12, coins: 140, first: true } :
    { stars: 0, time: 8.93, correct: 3, count: 4, average: 2.23, fastest: 1.38, coins: 0, first: false, pair: [7, 8], entry: '54' };
  const res = state.result ?? sample;
  const [a, b] = res.pair ?? [7, 8];
  const missed = state.reason === 'timeout';
  const title = success ? '闯关成功！' : missed ? '时间到了' : '再试一次';
  const subtitle = success ? '这一幕全答对了。' : missed ? '这题还没确认，看看答案再试一次。' : '离通关又近了一步，看看这道题。';
  const stars = Array.from({ length: 3 }, (_, i) => i < res.stars ?
    '<img src="assets/icons/reward-star.svg" alt="">' : icon('star', 'off')).join('');
  const stats = [[res.correct + ' / ' + res.count, '答对 / 已挑战'], [res.time.toFixed(2) + ' s', '累计用时'],
    [res.average.toFixed(2) + ' s', '平均每题'], [res.fastest.toFixed(2) + ' s', '最快一题']];
  const statsMarkup = stats.map(([value, label]) => '<div><b>' + value + '</b><small>' + label + '</small></div>').join('');
  return '<section class="game">' + crumb('星空罗盘 <span aria-hidden="true">/</span> <b>第 ' + state.level + ' 幕</b>') +
    '<div class="result-panel panel" data-outcome="' + state.outcome + '"><div class="result-copy">' +
    (success ? '<div class="result-stars" aria-label="获得 ' + res.stars + ' 星">' + stars + '</div>' : '<p class="kicker">' + icon('route') + '闯关回顾</p>') +
    '<h1>' + title + '</h1><p class="message">' + subtitle + '</p><div class="stat-grid">' + statsMarkup + '</div>' +
    '<div class="result-buttons"><button class="button secondary" ' + (success ? 'data-action="retry">再玩本幕' : 'data-screen="home">返回地图') +
    '</button><button class="button primary" ' + (success && state.level === 6 ? 'data-screen="home">返回地图' :
      'data-action="' + (success ? 'next' : 'retry') + '">' + (success ? '下一幕' : '再来一次')) + icon('arrow') + '</button></div></div>' +
    '<aside class="reward-pane">' + (success ?
      '<div class="reward-top"><h2 class="reward-title">星空罗盘拼图</h2><span class="kicker">' + state.cleared + ' / 6 块</span></div>' +
      puzzle(0, state.cleared) + '<div class="reward-tags">' +
      (res.first ? '<span>' + icon('puzzle') + '新拼图 +1</span>' : '') +
      '<span>' + icon('coin') + '时间金币 +' + res.coins + '</span></div>' :
      '<div class="reward-top"><h2 class="reward-title">这题的正确答案</h2></div><div class="review"><strong>' +
      a + ' × ' + b + ' = <b>' + a * b + '</b></strong><p>' + (missed ? '你的作答：未提交' : '你输入了 ' + res.entry) +
      '</p></div>') + '</aside></div></section>';
}
function stopPlay() {
  cancelAnimationFrame(state.timer);
  clearTimeout(state.pending);
  state.deadline = 0;
}
function show(route, { focus = true } = {}) {
  if (route !== 'play') stopPlay();
  state.route = route;
  document.body.dataset.screen = route;
  const rendering = { home, play, result: resultContent, album };
  screen.innerHTML = rendering[route]();
  if (route === 'play') {
    updateAnswer();
    updateClock();
  }
  if (focus) {
    window.scrollTo(0, 0);
    screen.focus({ preventScroll: true });
  }
}
function openDialog(body) {
  state.dialogReturn = document.activeElement;
  dialog.innerHTML = '<div class="dialog-wrap">' + body + '</div>';
  dialog.showModal();
}
function closeButton() {
  return '<button class="icon-button" data-action="close" aria-label="关闭" autofocus>' + icon('close') + '</button>';
}
function showLevels() {
  const levelMarkup = levels.map(([count, limit], i) => {
    const num = i + 1;
    const cleared = num <= state.cleared;
    const current = num === state.cleared + 1;
    const locked = !cleared && !current;
    return '<button class="level" ' + (current ? 'aria-current="step" ' : '') +
      (locked ? 'disabled' : 'data-level="' + num + '"') + '><span class="index">' + num + '</span><span><b>第 ' + num +
      ' 幕</b><small>' + count + ' 题 · 每题 ' + limit.toFixed(1) + ' 秒</small></span><span class="marks ' +
      (cleared ? 'stars' : '') + '">' + (cleared ? '<span class="visually-hidden">已获 3 星</span>' + icon('star').repeat(3) :
        current ? icon('arrow') : '<span class="visually-hidden">未解锁</span>' + icon('lock')) + '</span></button>';
  }).join('');
  openDialog('<header class="dialog-head"><img src="' + asset(0) + '" alt=""><div><h2 id="dialogHeading">星空罗盘</h2><p>' +
    chapters[0][1] + '</p></div>' + closeButton() + '</header><div class="levels">' + levelMarkup + '</div>');
}
function showLeave() {
  if (state.locked) return;
  stopPlay();
  openDialog('<header class="dialog-head"><h2 id="dialogHeading">离开这次挑战？</h2>' + closeButton() +
    '</header><p class="dialog-copy">这次作答不会计入成绩，之前得到的奖励会保留。</p>' +
    '<div class="dialog-actions"><button class="button secondary" data-action="close">继续答题</button>' +
    '<button class="button primary" data-action="leave-home">返回地图</button></div>');
}
function updateAnswer() {
  const output = $('.answer');
  output.textContent = state.entry;
  output.dataset.state = state.status;
  $('.feedback-line').dataset.state = state.status;
  if (state.status === 'correct') $('.feedback-line').textContent = '答对了！';
  if (state.status === 'wrong' || state.status === 'timeout') {
    const [a, b] = levelPair();
    $('.feedback-line').textContent = (state.status === 'wrong' ? '正确答案是 ' : '时间到 · 正确答案是 ') + a * b;
  }
  $('.key.ok').disabled = state.locked || !state.entry;
}
function updateClock() {
  const urgent = state.seconds / levels[state.level - 1][1] <= .35;
  $('#time').textContent = Math.max(0, state.seconds).toFixed(2);
  const zone = $('.timer-zone');
  if (urgent && zone.dataset.urgent !== 'true') zone.classList.add('motion-urgent');
  zone.dataset.urgent = urgent;
  $('.timer-label').textContent = urgent ? '快到时间了' : '本题剩余';
  $('.time-track').dataset.urgent = urgent;
  $('.time-track i').style.transform = 'scaleX(' + Math.max(0, state.seconds / levels[state.level - 1][1]) + ')';
  const combo = $('.combo');
  combo.hidden = state.combo < 2 || state.comboSeconds <= 0;
  $('.combo-track i').style.transform = 'scaleX(' + Math.max(0, state.comboSeconds / 10) + ')';
}
function clock(t) {
  state.seconds = Math.max(0, (state.deadline - t) / 1000);
  if (state.combo >= 2) state.comboSeconds = Math.max(0, (state.comboDeadline - t) / 1000);
  updateClock();
  if (state.seconds <= 0) resolveAnswer(true);
  else state.timer = requestAnimationFrame(clock);
}
function startClock() {
  state.deadline = performance.now() + state.seconds * 1000;
  state.comboDeadline = performance.now() + state.comboSeconds * 1000;
  state.timer = requestAnimationFrame(clock);
}
function announceQuestion() {
  state.status = '';
  state.entry = '';
  state.seconds = levels[state.level - 1][1];
  state.locked = true;
  state.snapshot = false;
  show('play', { focus: false });
  $('.equation').classList.add('motion-question');
  if (state.combo >= 2) $('.combo').classList.add('motion-combo');
  state.pending = setTimeout(() => {
    state.locked = false;
    startClock();
  }, reducedMotion.matches ? 0 : 260);
}
function startLevel(level = 3) {
  stopPlay();
  state.level = level;
  state.index = 0;
  state.combo = 0;
  state.comboSeconds = 0;
  state.attemptTimes = [];
  state.result = null;
  announceQuestion();
  window.scrollTo(0, 0);
  screen.focus({ preventScroll: true });
}
function finishRound(success, pair, entry) {
  const [count, limit] = levels[state.level - 1];
  const times = state.attemptTimes;
  const total = times.reduce((sum, seconds) => sum + seconds, 0);
  const remaining = count * limit - total;
  const ratio = remaining / (count * limit);
  const stars = success ? (ratio >= .35 ? 3 : ratio >= .18 ? 2 : 1) : 0;
  const first = success && state.level > state.cleared;
  const coins = success ? Math.floor(remaining / 5) * 10 + (stars === 3 ? 20 : 0) + (first ? 50 : 0) : 0;
  if (first) {
    state.cleared += 1;
    state.stars += stars;
  }
  state.coins += coins;
  state.outcome = success ? 'success' : 'retry';
  state.result = { stars, time: total, count: times.length, correct: success ? count : times.length - 1,
    average: total / times.length, fastest: Math.min(...times), coins, first, pair, entry };
  show('result');
  if (success) $('.result-stars').classList.add('motion-stars');
}
function resolveAnswer(timeout = false) {
  const pair = levelPair();
  const [count, limit] = levels[state.level - 1];
  const value = state.entry;
  const correct = !timeout && Number(value) === pair[0] * pair[1];
  stopPlay();
  state.locked = true;
  state.reason = timeout ? 'timeout' : 'wrong';
  state.status = correct ? 'correct' : state.reason;
  state.attemptTimes.push(limit - state.seconds);
  updateAnswer();
  $('.answer').classList.add(correct ? 'motion-correct' : timeout ? 'motion-timeout' : 'motion-wrong');
  state.pending = setTimeout(() => {
    if (!correct || state.index + 1 === count) {
      finishRound(correct, pair, value);
      return;
    }
    state.combo++;
    state.comboSeconds = 10;
    state.index++;
    announceQuestion();
  }, correct ? 420 : timeout ? 1400 : 1250);
}
function press(key) {
  if (state.route !== 'play' || dialog.open || state.locked) return;
  if (state.snapshot) {
    state.snapshot = false;
    startClock();
  }
  if (key === 'delete') state.entry = state.entry.slice(0, -1);
  else if (key === 'ok') {
    if (state.entry) resolveAnswer();
  } else if (state.entry.length < 2) state.entry += key;
  updateAnswer();
}

const actions = {
  close: () => dialog.close(),
  levels: showLevels,
  continue: () => startLevel(Math.min(state.cleared + 1, 6)),
  leave: showLeave,
  'leave-home': () => { show('home'); dialog.close(); },
  retry: () => startLevel(state.level),
  next: () => startLevel(Math.min(state.level + 1, 6)),
  unavailable: () => notify('这个功能还在开发中'),
};
document.addEventListener('click', (event) => {
  const control = event.target.closest('[data-screen],[data-action],[data-key],[data-theme-mode],[data-level],.sound');
  if (!control || control === document.body) return;
  if (control.dataset.screen) { event.preventDefault(); show(control.dataset.screen); }
  if (control.dataset.action) actions[control.dataset.action]();
  if (control.dataset.key) {
    press(control.dataset.key);
    if (event.detail > 0) screen.focus({ preventScroll: true });
  }
  if (control.dataset.level) { startLevel(Number(control.dataset.level)); dialog.close(); }
  if (control.dataset.themeMode) {
    applyTheme(control.dataset.themeMode, true);
    $('.theme-picker').open = false;
    $('.theme-picker summary').focus();
  }
  if (control.classList.contains('sound')) {
    applySound(!state.muted);
    writePreference('mute', String(state.muted));
    notify(state.muted ? '声音已关闭' : '声音已开启');
  }
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && $('.theme-picker').open && !dialog.open) {
    $('.theme-picker').open = false;
    $('.theme-picker summary').focus();
    return;
  }
  if (dialog.open || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
  if (state.route === 'result' && event.key.toLowerCase() === 'r') startLevel(state.level);
  if (state.route !== 'play') return;
  if (event.key === 'Escape') { event.preventDefault(); showLeave(); return; }
  const special = { Enter: 'ok', ' ': 'ok', Backspace: 'delete', Delete: 'delete' };
  const key = special[event.key] ?? (/^[0-9]$/.test(event.key) ? event.key : null);
  if (!key || (key === 'ok' && event.target.closest('a,summary,button'))) return;
  event.preventDefault();
  press(key);
});
dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
dialog.addEventListener('close', () => {
  if (state.dialogReturn?.isConnected) state.dialogReturn.focus();
  else screen.focus({ preventScroll: true });
  if (state.route === 'play' && !state.locked && !state.snapshot && !state.deadline) startClock();
});
darkPreference.addEventListener('change', () => { if (state.theme === 'auto') applyTheme('auto'); });
applyTheme(query.get('theme') ?? readPreference('theme', 'auto'));
applySound(readPreference('mute', 'false') === 'true');
const route = query.get('screen') ?? 'home';
const fixture = query.get('state');
if (route === 'play') {
  state.entry = fixture === 'typing' ? '56' : fixture === 'urgent' ? '5' : '';
  state.seconds = fixture === 'urgent' ? 1.42 : 3.82;
  state.snapshot = true;
  state.attemptTimes = [2.1, 2.2, 1.8];
  show(route, { focus: false });
} else if (route === 'result') {
  state.outcome = fixture === 'wrong' || fixture === 'timeout' ? 'retry' : 'success';
  state.reason = fixture === 'timeout' ? 'timeout' : 'wrong';
  if (state.outcome === 'success') state.cleared = 3;
  show(route, { focus: false });
} else if (route === 'album') {
  state.cleared = 3;
  show(route, { focus: false });
} else {
  show('home', { focus: false });
  if (route === 'levels') showLevels();
}
