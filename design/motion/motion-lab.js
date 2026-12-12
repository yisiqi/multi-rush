const demos = [
  ['按键回弹', '100 ms', 'motion-key', '<span class="key">8</span>'],
  ['题目入场', '260 ms', 'motion-question', '<span class="equation">7 <span class="operator">×</span> 8</span>'],
  ['答对', '300 ms', 'motion-correct', '<span class="answer" data-state="correct">56</span>'],
  ['答错', '280 ms', 'motion-wrong', '<span class="answer" data-state="wrong">54</span><small>正确答案 56</small>'],
  ['超时', '240 ms', 'motion-timeout', '<span class="answer" data-state="timeout">—</span><small>时间到</small>'],
  ['剩余时间警示', '240 ms', 'motion-urgent', '<span class="timer-zone" data-urgent="true"><span class="timer-block"><b>1.42 s</b></span></span>'],
  ['连击增长', '260 ms', 'motion-combo', '<span class="combo">连击 ×4</span>'],
  ['通关授星', '490 ms', 'motion-stars', '<span class="result-stars">' + '<img src="../assets/icons/reward-star.svg" alt="星星">'.repeat(3) + '</span>'],
  ['拼图飞入', '380 ms', 'flight', '<span class="flight-track"><img src="../assets/icons/reward-piece.svg" alt="新碎片"><span class="slot" aria-label="目标格"></span></span>'],
  ['集齐并解锁', '650 ms', 'unlock', '<span class="unlock">下一节</span>'],
];
const samples = document.querySelector('#samples');
samples.innerHTML = demos.map(([label,time,kind,body]) =>
  '<button class="sample" data-motion="' + kind + '"><span class="sample-top"><b>' +
  label + '</b><small>' + time + '</small></span><span class="sample-body">' + body + '</span></button>'
).join('');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const flights = new WeakMap();
async function fly(body) {
  const previous = flights.get(body);
  if (previous) previous.animation.cancel();
  const slot = body.querySelector('.slot');
  slot.classList.remove('landed');
  if (reduced.matches) { slot.classList.add('landed'); return; }
  const origin = body.querySelector('img');
  const start = origin.getBoundingClientRect();
  const end = slot.getBoundingClientRect();
  const frame = body.getBoundingClientRect();
  const sprite = origin.cloneNode();
  sprite.alt = '';
  sprite.className = 'flight-piece';
  sprite.style.left = start.left - frame.left + 'px';
  sprite.style.top = start.top - frame.top + 'px';
  body.append(sprite);
  const frames = Array.from({ length: 9 }, (_, i) => {
    const t = i / 8;
    const y = (end.top - start.top) * t - Math.sin(Math.PI * t) * 27;
    return { transform: 'translate(' + (end.left - start.left) * t + 'px,' + y + 'px) rotate(' + 23 * Math.sin(Math.PI * t) + 'deg)' };
  });
  const animation = sprite.animate(frames, { duration: 380, easing: 'cubic-bezier(.22,.72,.27,1)' });
  flights.set(body, { animation, sprite });
  try {
    await animation.finished;
    slot.classList.add('landed');
  } catch { /* A repeat click restarts the sample. */ }
  finally {
    sprite.remove();
    if (flights.get(body)?.animation === animation) flights.delete(body);
  }
}
samples.addEventListener('click', (event) => {
  const tile = event.target.closest('.sample');
  if (!tile) return;
  const motion = tile.dataset.motion;
  const body = tile.querySelector('.sample-body');
  const target = body.firstElementChild;
  if (motion === 'flight') { fly(body); return; }
  if (motion === 'unlock') {
    target.textContent = '下一节已解锁';
    target.classList.add('revealed');
  }
  const animationClass = motion === 'unlock' ? 'motion-lock' : motion;
  target.classList.remove(animationClass);
  void target.offsetWidth;
  target.classList.add(animationClass);
});
const system = matchMedia('(prefers-color-scheme: dark)');
document.documentElement.dataset.theme = system.matches ? 'night' : 'day';
document.querySelector('#appearance').addEventListener('click', () => {
  document.documentElement.dataset.theme = document.documentElement.dataset.theme === 'night' ? 'day' : 'night';
});
