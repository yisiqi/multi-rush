import { useEffect, useRef, useState } from 'react'
import Sprite from './Sprite'

/* ── 数据：从 difficulty.js 搬过来的节表 ─────────────────────── */
// 术语见 docs/术语表.md：代码字段名沿用 chapters（= 节）、levels（= 幕）
const CHAPTERS = [
  { id: 1, name: '星空罗盘', slug: '01-compass', poem: '北极星下，指针指向归途' },
  { id: 2, name: '深海宝箱', slug: '02-ocean', poem: '沉船之底，锁孔藏着潮声' },
  { id: 3, name: '沙漠金字塔', slug: '03-pyramid', poem: '黄沙之下，法老数着星辰' },
  { id: 4, name: '丛林图腾', slug: '04-jungle', poem: '藤蔓缠绕，古老的低语' },
  { id: 5, name: '火山熔炉', slug: '05-volcano', poem: '烈焰之中，锻造者未眠' },
  { id: 6, name: '极地冰川', slug: '06-glacier', poem: '极光尽头，时间被冻结' },
]

const LEVELS = [
  { n: 10, qTime: 7.0 }, { n: 12, qTime: 6.5 }, { n: 12, qTime: 5.5 },
  { n: 15, qTime: 4.5 }, { n: 15, qTime: 4.0 }, { n: 18, qTime: 3.5 },
]

const art = (i: number) => `/skin/assets/chapters/${CHAPTERS[i].slug}.svg`

/* ── 图标 ─────────────────────────────────────────────────────── */
function Icon({ name, className = '' }: { name: string; className?: string }) {
  return (
    <svg className={`icon ${className}`} aria-hidden="true" focusable="false">
      <use href={`#${name}`} />
    </svg>
  )
}

/* ── 资源条 ───────────────────────────────────────────────────── */
function Inventory({ coins, pieces, stars }: { coins: number; pieces: number; stars: number }) {
  return (
    <div className="inventory">
      <span aria-label={`金币 ${coins}`}><Icon name="coin" />{coins}</span>
      <span aria-label={`拼图 ${pieces} / 36`}><Icon name="puzzle" />{pieces} / 36</span>
      <span aria-label={`星星 ${stars}`}><Icon name="star" />{stars}</span>
    </div>
  )
}

/* ── 地图屏 ───────────────────────────────────────────────────── */
function MapScreen({ onStart }: { onStart: () => void }) {
  const current = 1
  const cleared = 3
  const curLevel = 4

  return (
    <section className="world" aria-label="藏宝地图">
      <div className="world-map" role="img" aria-label="六座小岛由航线串联" />
      <div className="world-inventory">
        <Inventory coins={240} pieces={4} stars={10} />
      </div>
      <div className="game-title">
        <p>ＭＵＬＴＩＲＵＳＨ</p>
        <h1>乘法竞速赛</h1>
        <span>第一章 · 藏宝群岛</span>
      </div>
      <div className="waypoints">
        {CHAPTERS.map((c, i) => {
          const isCurrent = c.id === current
          const unlocked = i === 0
          return (
            <button
              key={c.id}
              className={`map-node node-${i + 1}${isCurrent ? ' current' : unlocked ? ' cleared' : ' locked'}`}
              disabled={!unlocked}
              aria-label={c.name}
            >
              <span className="medallion">
                <img src={isCurrent ? '/skin/assets/icons/compass.svg' : art(i)} alt="" />
                {unlocked ? null : <i className="seal"><Icon name="lock" /></i>}
              </span>
              <b>{c.name}</b>
              {isCurrent ? <small>{cleared} / 6 幕</small> : null}
            </button>
          )
        })}
      </div>
      <div className="expedition">
        <button className="button primary expedition-button" onClick={onStart}>
          <span>继续探险<small>{CHAPTERS[0].name} · 第 {curLevel} 幕</small></span>
          <Icon name="arrow" />
        </button>
        <nav className="game-dock" aria-label="探险记录">
          <button><Icon name="puzzle" /><span>拼图</span></button>
          <button aria-disabled="true"><Icon name="book" /><span>错题本</span></button>
          <button aria-disabled="true"><Icon name="chart" /><span>统计</span></button>
        </nav>
      </div>
    </section>
  )
}

/* ── 答题屏：计时器直接改 DOM，不走 React state ────────────────── */
function PlayScreen({ onBack }: { onBack: () => void }) {
  const level = LEVELS[2]                 // 第 3 幕
  const [index] = useState(3)             // 第 4 题
  const [entry, setEntry] = useState('56')
  const [status, setStatus] = useState<'' | 'correct' | 'wrong'>('')
  const timeRef = useRef<HTMLSpanElement>(null)
  const barRef = useRef<HTMLElement>(null)
  const remainRef = useRef(level.qTime * 1000)

  useEffect(() => {
    let raf = 0
    let last = performance.now()
    const tick = (now: number) => {
      const dt = now - last
      last = now
      remainRef.current = Math.max(0, remainRef.current - dt)
      const frac = remainRef.current / (level.qTime * 1000)

      if (timeRef.current) timeRef.current.textContent = (remainRef.current / 1000).toFixed(2)
      if (barRef.current) barRef.current.style.transform = `scaleX(${frac})`

      const urgent = frac <= 0.35
      document.querySelector('.timer-zone')?.setAttribute('data-urgent', String(urgent))
      document.querySelector('.time-track')?.setAttribute('data-urgent', String(urgent))

      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [level.qTime])

  const press = (k: string) => {
    if (k === 'delete') setEntry((e) => e.slice(0, -1))
    else if (k === 'ok') setStatus(entry === '56' ? 'correct' : 'wrong')
    else setEntry((e) => (e.length < 2 ? e + k : e))
  }

  const dots = Array.from({ length: level.n }, (_, i) => (
    <i key={i} className={`dot ${i < index ? 'done' : i === index ? 'current' : ''}`} />
  ))

  const keys = ['1','2','3','4','5','6','7','8','9','delete','0','ok']

  return (
    <section className="game" aria-label="答题">
      <div className="breadcrumb">
        <button className="icon-button" onClick={onBack} aria-label="离开本幕"><Icon name="back" /></button>
        <div className="breadcrumb-label">{CHAPTERS[0].name} <span aria-hidden="true">/</span> <b>第 3 幕</b></div>
      </div>
      <div className="play-panel panel">
        <div className="play-head">
          <div className="question-index">
            <b>第 {index + 1} 题 / 共 {level.n} 题</b>
            <small>每题 {level.qTime.toFixed(1)} 秒</small>
          </div>
          <div className="timer-zone" data-urgent="false">
            <div className="timer-block">
              <Icon name="clock" />
              <b><span ref={timeRef}>{(level.qTime).toFixed(2)}</span><span className="units"> s</span></b>
            </div>
            <span className="timer-label">本题剩余</span>
          </div>
        </div>
        <div className="time-track" aria-hidden="true"><i ref={barRef} /></div>
        <div className="play-body">
          <div className="problem">
            <h1 className="equation" aria-label="7 乘以 8 等于多少">
              <span>7</span><span className="operator">×</span><span>8</span>
              <span className="operator">=</span><span className="qm">?</span>
            </h1>
            <output className="answer" data-state={status || undefined}>{entry}</output>
            <div className="feedback-line" data-state={status || undefined} role="status">
              {status === 'correct' ? '答对了！' : status === 'wrong' ? '正确答案是 56' : '输入答案，点确认'}
            </div>
          </div>
          <div className="keypad" role="group" aria-label="数字键盘">
            {keys.map((k) => (
              <button
                key={k}
                className={`key${k === 'delete' ? ' delete' : k === 'ok' ? ' ok' : ''}`}
                onClick={() => press(k)}
                aria-label={k === 'delete' ? '删除一位' : k === 'ok' ? '确认答案' : k}
              >
                {k === 'delete' ? <Icon name="delete" /> : k === 'ok' ? <><Icon name="check" /><span>确认</span></> : k}
              </button>
            ))}
          </div>
        </div>
        <div className="play-foot">
          <div className="dots" aria-hidden="true">{dots}</div>
          <div className="combo"><Icon name="flame" />连击 ×<b>3</b>
            <div className="combo-track" aria-hidden="true"><i style={{ transform: 'scaleX(0.72)' }} /></div>
          </div>
        </div>
      </div>
      <p className="keyboard-tip"><Icon name="keyboard" />数字键输入 · Enter / 空格确认 · Backspace 删除</p>
    </section>
  )
}

/* ── App ──────────────────────────────────────────────────────── */
export default function App() {
  const [route, setRoute] = useState<'home' | 'play'>('home')
  const [theme, setTheme] = useState<'day' | 'night'>('day')

  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  return (
    <>
      <Sprite />
      <div className="shell">
        <header className="topbar game-hud">
          <a className="wordmark" href="#" aria-label="乘法竞速赛首页">
            <img src="/skin/assets/icons/compass.svg" width="42" height="42" alt="" />
            <span className="visually-hidden">乘法竞速赛</span>
          </a>
          <div className="top-actions">
            <button className="icon-button sound" aria-label="关闭声音"><Icon name="sound" /></button>
            <button className="icon-button" aria-label="切换主题"
              onClick={() => setTheme((t) => (t === 'day' ? 'night' : 'day'))}>
              <Icon name={theme === 'day' ? 'sun' : 'moon'} />
            </button>
          </div>
        </header>
        <main id="screen" tabIndex={-1} data-screen={route}>
          {route === 'home'
            ? <MapScreen onStart={() => setRoute('play')} />
            : <PlayScreen onBack={() => setRoute('home')} />}
        </main>
      </div>
    </>
  )
}
