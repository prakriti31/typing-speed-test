import { useState, useEffect, useRef, useCallback } from 'react'
import data from '../data.json'
import Confetti from './components/Confetti'

/* ── Helpers ─────────────────────────────── */

function getRandomPassage(difficulty) {
  const list = data[difficulty]
  return list[Math.floor(Math.random() * list.length)]
}

function calcWPM(charStatuses, elapsedSeconds) {
  if (elapsedSeconds < 1) return 0
  const correct = charStatuses.filter(s => s === 'correct').length
  return Math.round((correct / 5) / (elapsedSeconds / 60))
}

function calcAccuracy(totalTyped, totalErrors) {
  if (totalTyped === 0) return 100
  return Math.max(0, Math.round(((totalTyped - totalErrors) / totalTyped) * 100))
}

function formatTime(mode, elapsed) {
  const secs = mode === 'timed' ? Math.max(0, 60 - elapsed) : elapsed
  const m = Math.floor(secs / 60)
  const s = secs % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

/* ── App ─────────────────────────────────── */

export default function App() {
  const [difficulty, setDifficulty] = useState('hard')
  const [mode, setMode] = useState('timed')
  const [passage, setPassage] = useState(() => getRandomPassage('hard'))
  const [phase, setPhase] = useState('idle') // 'idle' | 'active' | 'finished'
  const [charStatuses, setCharStatuses] = useState([])
  const [inputIndex, setInputIndex] = useState(0)
  const [totalTyped, setTotalTyped] = useState(0)
  const [totalErrors, setTotalErrors] = useState(0)
  const [elapsed, setElapsed] = useState(0)
  const [finalStats, setFinalStats] = useState(null)
  const [personalBest, setPersonalBest] = useState(() => {
    const pb = localStorage.getItem('typing-pb')
    return pb ? parseInt(pb, 10) : null
  })
  const [resultType, setResultType] = useState('complete') // 'baseline' | 'newpb' | 'complete'

  const inputRef = useRef(null)
  const timerRef = useRef(null)
  const startTimeRef = useRef(null)
  const elapsedRef = useRef(0)

  /* ── Init charStatuses when passage changes ── */
  useEffect(() => {
    setCharStatuses(new Array(passage.text.length).fill('untyped'))
    setInputIndex(0)
    setTotalTyped(0)
    setTotalErrors(0)
    setElapsed(0)
    elapsedRef.current = 0
  }, [passage])

  /* ── Timer ───────────────────────────────── */
  const stopTimer = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }
  }, [])

  const startTimer = useCallback(() => {
    startTimeRef.current = Date.now() - elapsedRef.current * 1000
    timerRef.current = setInterval(() => {
      const secs = Math.floor((Date.now() - startTimeRef.current) / 1000)
      elapsedRef.current = secs
      setElapsed(secs)
    }, 200)
  }, [])

  /* ── End test ────────────────────────────── */
  const endTest = useCallback((statuses, typed, errors, elapsedSecs) => {
    stopTimer()
    const wpm = calcWPM(statuses, elapsedSecs)
    const accuracy = calcAccuracy(typed, errors)
    const correctChars = statuses.filter(s => s === 'correct').length

    setFinalStats({ wpm, accuracy, correctChars, errorChars: errors })
    setPhase('finished')

    setPersonalBest(prev => {
      if (prev === null) {
        localStorage.setItem('typing-pb', wpm)
        setResultType('baseline')
        return wpm
      } else if (wpm > prev) {
        localStorage.setItem('typing-pb', wpm)
        setResultType('newpb')
        return wpm
      } else {
        setResultType('complete')
        return prev
      }
    })
  }, [stopTimer])

  /* ── Start test ──────────────────────────── */
  const startTest = useCallback(() => {
    if (phase !== 'idle') return
    setPhase('active')
    inputRef.current?.focus()
    startTimer()
  }, [phase, startTimer])

  /* ── Timed mode auto-end ─────────────────── */
  useEffect(() => {
    if (phase === 'active' && mode === 'timed' && elapsed >= 60) {
      endTest(charStatuses, totalTyped, totalErrors, elapsed)
    }
  }, [elapsed, phase, mode, charStatuses, totalTyped, totalErrors, endTest])

  /* ── Keydown handler ─────────────────────── */
  const handleKeyDown = useCallback((e) => {
    if (phase === 'idle') {
      if (e.key.length === 1 || e.key === 'Backspace') {
        startTest()
      }
      return
    }
    if (phase !== 'active') return

    const { key } = e

    if (key === 'Backspace') {
      e.preventDefault()
      setCharStatuses(prev => {
        if (inputIndex === 0) return prev
        const next = [...prev]
        next[inputIndex - 1] = 'untyped'
        return next
      })
      setInputIndex(prev => Math.max(0, prev - 1))
      return
    }

    if (key.length !== 1) return
    if (e.ctrlKey || e.metaKey || e.altKey) return
    e.preventDefault()

    const expected = passage.text[inputIndex]
    const isCorrect = key === expected

    setCharStatuses(prev => {
      const next = [...prev]
      next[inputIndex] = isCorrect ? 'correct' : 'incorrect'
      return next
    })

    setTotalTyped(prev => prev + 1)
    if (!isCorrect) setTotalErrors(prev => prev + 1)

    const nextIndex = inputIndex + 1

    if (nextIndex === passage.text.length) {
      setInputIndex(nextIndex)
      const newStatuses = [...charStatuses]
      newStatuses[inputIndex] = isCorrect ? 'correct' : 'incorrect'
      const newTyped = totalTyped + 1
      const newErrors = isCorrect ? totalErrors : totalErrors + 1
      endTest(newStatuses, newTyped, newErrors, elapsedRef.current || 1)
      return
    }

    setInputIndex(nextIndex)
  }, [phase, inputIndex, passage.text, charStatuses, totalTyped, totalErrors, startTest, endTest])

  /* ── Restart ─────────────────────────────── */
  const restart = useCallback(() => {
    stopTimer()
    const newPassage = getRandomPassage(difficulty)
    setPassage(newPassage)
    setPhase('idle')
    setFinalStats(null)
    elapsedRef.current = 0
    setElapsed(0)
  }, [difficulty, stopTimer])

  /* ── Change difficulty / mode (resets) ───── */
  const changeDifficulty = (d) => {
    if (phase === 'active') stopTimer()
    setDifficulty(d)
    setPassage(getRandomPassage(d))
    setPhase('idle')
    setFinalStats(null)
    elapsedRef.current = 0
    setElapsed(0)
  }

  const changeMode = (m) => {
    if (phase === 'active') stopTimer()
    setMode(m)
    setPhase('idle')
    setFinalStats(null)
    elapsedRef.current = 0
    setElapsed(0)
  }

  /* ── Focus hidden input when test starts ──── */
  useEffect(() => {
    if (phase === 'active') {
      inputRef.current?.focus()
    }
  }, [phase])

  /* ── Cleanup on unmount ──────────────────── */
  useEffect(() => () => stopTimer(), [stopTimer])

  /* ── Derived display values ──────────────── */
  const wpm = phase === 'active' ? calcWPM(charStatuses, elapsed) : 0
  const accuracy = phase === 'active' ? calcAccuracy(totalTyped, totalErrors) : 100
  const timeDisplay = formatTime(mode, elapsed)

  /* ── Render ──────────────────────────────── */
  return (
    <div className="app">
      {/* Hidden keyboard capture input */}
      <input
        ref={inputRef}
        className="hidden-input"
        type="text"
        onKeyDown={handleKeyDown}
        onInput={e => { e.target.value = '' }}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck="false"
        readOnly={false}
        tabIndex={-1}
        aria-hidden="true"
      />

      {/* Header */}
      <header className="header">
        <div className="logo">
          <img className="logo-icon-large" src="/assets/images/logo-large.svg" alt="Typing Speed Test" />
          <img className="logo-icon-small" src="/assets/images/logo-small.svg" alt="Typing Speed Test" />
          <div className="logo-text">
            <h1>Typing Speed Test</h1>
            <p>Type as fast as you can in 60 seconds</p>
          </div>
        </div>
        <div className="personal-best">
          <img src="/assets/images/icon-personal-best.svg" alt="trophy" />
          <span>
            <span className="pb-label-full">Personal best: </span>
            <span className="pb-label-short">Best: </span>
            <span className="pb-value">
              {personalBest !== null ? `${personalBest} WPM` : '— WPM'}
            </span>
          </span>
        </div>
      </header>

      {phase === 'finished' && finalStats ? (
        <ResultsScreen
          finalStats={finalStats}
          resultType={resultType}
          personalBest={personalBest}
          onRestart={restart}
        />
      ) : (
        <>
          {/* Stats + Controls bar */}
          <div className="stats-controls">
            <div className="stats">
              <div className="stat-item">
                <span className="stat-label">WPM:</span>
                <span className="stat-value">{wpm}</span>
              </div>
              <div className="stat-item">
                <span className="stat-label">Accuracy:</span>
                <span className={`stat-value${phase === 'active' && accuracy < 100 ? ' stat-accuracy-error' : ''}`}>
                  {accuracy}%
                </span>
              </div>
              <div className="stat-item">
                <span className="stat-label">Time:</span>
                <span className="stat-value time">{timeDisplay}</span>
              </div>
            </div>

            {/* Desktop controls */}
            <div className="controls">
              <div className="control-group">
                <span className="control-label">Difficulty:</span>
                <div className="btn-group">
                  {['easy', 'medium', 'hard'].map(d => (
                    <button
                      key={d}
                      className={`btn-toggle${difficulty === d ? ' active' : ''}`}
                      onClick={() => changeDifficulty(d)}
                    >
                      {d.charAt(0).toUpperCase() + d.slice(1)}
                    </button>
                  ))}
                </div>
              </div>
              <div className="control-group">
                <span className="control-label">Mode:</span>
                <div className="btn-group">
                  <button
                    className={`btn-toggle${mode === 'timed' ? ' active' : ''}`}
                    onClick={() => changeMode('timed')}
                  >
                    Timed (60s)
                  </button>
                  <button
                    className={`btn-toggle${mode === 'passage' ? ' active' : ''}`}
                    onClick={() => changeMode('passage')}
                  >
                    Passage
                  </button>
                </div>
              </div>
            </div>

            {/* Mobile dropdowns */}
            <div className="controls-mobile">
              <div className="select-wrapper">
                <select
                  className="mobile-select"
                  value={difficulty}
                  onChange={e => changeDifficulty(e.target.value)}
                >
                  <option value="easy">Easy</option>
                  <option value="medium">Medium</option>
                  <option value="hard">Hard</option>
                </select>
              </div>
              <div className="select-wrapper">
                <select
                  className="mobile-select"
                  value={mode}
                  onChange={e => changeMode(e.target.value)}
                >
                  <option value="timed">Timed (60s)</option>
                  <option value="passage">Passage</option>
                </select>
              </div>
            </div>
          </div>

          {/* Typing area */}
          <div
            className="passage-section"
            tabIndex={0}
            onClick={() => {
              inputRef.current?.focus()
              if (phase === 'idle') startTest()
            }}
            onKeyDown={handleKeyDown}
          >
            <div className={`passage-text${phase === 'idle' ? ' blurred' : ''}`}>
              {passage.text.split('').map((char, i) => (
                <span
                  key={i}
                  className={[
                    'char',
                    charStatuses[i] || 'untyped',
                    i === inputIndex && phase === 'active' ? 'cursor' : '',
                  ].filter(Boolean).join(' ')}
                >
                  {char}
                </span>
              ))}
            </div>

            {phase === 'idle' && (
              <div className="start-overlay">
                <button className="btn-start" onClick={e => { e.stopPropagation(); startTest() }}>
                  Start Typing Test
                </button>
                <span className="start-hint">Or click the text and start typing</span>
              </div>
            )}
          </div>

          {/* Restart button (while active) */}
          {phase === 'active' && (
            <div className="restart-area">
              <button className="btn-restart" onClick={restart}>
                Restart Test
                <img src="/assets/images/icon-restart.svg" alt="" />
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}

/* ── Results Screen ──────────────────────── */

const RESULT_CONTENT = {
  baseline: {
    icon: '/assets/images/icon-completed.svg',
    title: 'Baseline Established!',
    subtitle: "You've set the bar. Now the real challenge begins—time to beat it.",
    btnLabel: 'Beat This Score',
  },
  newpb: {
    icon: '/assets/images/icon-new-pb.svg',
    title: 'High Score Smashed!',
    subtitle: "You're getting faster. That was incredible typing.",
    btnLabel: 'Beat This Score',
  },
  complete: {
    icon: '/assets/images/icon-completed.svg',
    title: 'Test Complete!',
    subtitle: 'Solid run. Keep pushing to beat your high score.',
    btnLabel: 'Go Again',
  },
}

function ResultsScreen({ finalStats, resultType, personalBest, onRestart }) {
  const content = RESULT_CONTENT[resultType] || RESULT_CONTENT.complete

  return (
    <div className="results-screen">
      {resultType === 'newpb' && <Confetti />}

      <img src="/assets/images/pattern-star-2.svg" className="deco-star-left" alt="" />
      <img src="/assets/images/pattern-star-1.svg" className="deco-star-right" alt="" />

      <img src={content.icon} className={`results-icon${resultType === 'newpb' ? ' newpb-icon' : ''}`} alt="" />
      <h2 className="results-title">{content.title}</h2>
      <p className="results-subtitle">{content.subtitle}</p>

      <div className="result-cards">
        <div className="result-card">
          <div className="result-card-label">WPM:</div>
          <div className="result-card-value">{finalStats.wpm}</div>
        </div>
        <div className="result-card">
          <div className="result-card-label">Accuracy:</div>
          <div className={`result-card-value ${finalStats.accuracy === 100 ? 'accuracy-perfect' : 'accuracy-val'}`}>
            {finalStats.accuracy}%
          </div>
        </div>
        <div className="result-card">
          <div className="result-card-label">Characters</div>
          <div className="result-card-value">
            <div className="chars-val">
              <span className="chars-correct">{finalStats.correctChars}</span>
              <span className="chars-sep">/</span>
              <span className="chars-errors">{finalStats.errorChars}</span>
            </div>
          </div>
        </div>
      </div>

      <button className="btn-go-again" onClick={onRestart}>
        {content.btnLabel}
        <img src="/assets/images/icon-restart.svg" alt="" />
      </button>
    </div>
  )
}
