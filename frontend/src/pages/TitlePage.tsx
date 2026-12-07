import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { useLanguage } from '../contexts/languageCtx'
import { useGame } from '../contexts/gameCtx'
import { playCue } from '../utils/sound'
import SoundControl from '../components/SoundControl'
import ScenarioBook from '../components/ScenarioBook'
import NotebookLeaf from '../components/NotebookLeaf'
import { DetectiveMark, GoldButton, OrnamentDivider } from '../components/ui/Noir'
import type { Lang } from '../i18n'
import './TitlePage.css'
import './TitleNotebook.css'
import Atmosphere from '../components/Atmosphere'

const LANGS: { value: Lang; label: string }[] = [
  { value: 'ja', label: '日本語' },
  { value: 'en', label: 'English' },
]

/** The cover swings open (1.3 s), a few blank pages turn over, and the case list is on the page behind them. */
const FLIP_AT = 1000
const LIST_AT = 2000
/** After a case is picked the notebook fades away, leaving the same desk behind the case file. */
const LEAVE_MS = 300
/** Closing takes as long as the cover's swing (TitlePage.css) */
const CLOSE_MS = 1300

/**
 * The first screen: a closed case notebook on the desk. Starting the game opens its cover, and the
 * cases are listed on the page inside. `startOpen` shows it already open (coming back from a case file).
 */
export default function TitlePage({ startOpen = false }: { startOpen?: boolean }) {
  const navigate = useNavigate()
  const { lang, setLang, tt } = useLanguage()
  const { resetGame } = useGame()
  const [opening, setOpening] = useState(startOpen)
  const [flip, setFlip] = useState<'none' | 'going' | 'done' | 'closing'>(startOpen ? 'done' : 'none') // the blank pages
  const [showList, setShowList] = useState(startOpen)
  const [leaving, setLeaving] = useState(false)
  const reset = useRef<Promise<void> | null>(null)
  // The opening/closing steps are timed; a new step (or leaving the page) cancels the ones still pending
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])
  const later = (fn: () => void, ms: number) => { timers.current.push(setTimeout(fn, ms)) }
  const cancelPending = () => { timers.current.forEach(clearTimeout); timers.current = [] }
  useEffect(() => cancelPending, [])

  const handleStart = () => {
    if (opening) return
    cancelPending()
    setOpening(true)
    reset.current = resetGame() // runs while the cover opens
    // one paper sound, as the page turns
    later(() => { setFlip('going'); playCue('bookPaper') }, FLIP_AT)
    later(() => setShowList(true), LIST_AT)
  }

  // Back closes the notebook again. Navigating alone isn't enough: "/" and
  // "/scenario-select" are the same component, so its open state would survive.
  // The turned pages go back over with the cover, and the pages stay in place
  // until the cover has shut on them (see .tnb[data-flip='closing'] in the CSS).
  const handleBack = () => {
    cancelPending()
    setShowList(false)
    setFlip('closing')
    setOpening(false)
    later(() => setFlip('none'), CLOSE_MS)
    if (startOpen) navigate('/')
  }

  const handlePicked = async () => {
    await reset.current
    setLeaving(true)
    later(() => navigate('/opening'), LEAVE_MS) // same desk behind both screens: no cut
  }

  return (
    <div className="noir">
      <div className="nr-scene nr-desk title">
        <Atmosphere />
        <SoundControl className="title__sound" />
        {showList && !leaving && (
          <div className="title__back">
            <GoldButton size="sm" label={tt('戻る', 'Back')} icon={<ArrowLeft size={16} />} onClick={handleBack} />
          </div>
        )}

        <div className={`tnb${opening ? ' is-open' : ''}${leaving ? ' is-leaving' : ''}`} data-flip={flip}>
          <div className="tnb__book">
            <div className="tnb__backcover" aria-hidden="true" />
            <div className="tnb__stack" aria-hidden="true" />
            <div className="tnb__stack tnb__stack--left" aria-hidden="true" />
            <div className="tnb__page" />
            {showList && <ScenarioBook onPicked={handlePicked} />}
            {[1, 2, 3].map(k => <NotebookLeaf key={k} k={k} />)}
            <div className="tnb__gutter" aria-hidden="true" />

            <div className="tnb__cover">
              <div className="tnb__face tnb__face--front">
                <div className="title__mark">
                  <DetectiveMark size={56} />
                </div>
                <h1 className="title__logo nr-gold-text">POIROT</h1>
                <p className="title__subtitle">A Mystery Investigation</p>
                <OrnamentDivider style={{ width: 240 }} />

                <div className="title__langs" role="radiogroup" aria-label="Language">
                  {LANGS.map(l => (
                    <button
                      key={l.value}
                      role="radio"
                      aria-checked={lang === l.value}
                      className={`title__lang${lang === l.value ? ' is-active' : ''}`}
                      onClick={() => setLang(l.value)}
                    >
                      {l.label}
                    </button>
                  ))}
                </div>

                <GoldButton
                  size="lg"
                  variant="primary"
                  label={lang === 'ja' ? 'ゲーム開始' : 'Game Start'}
                  chevron
                  onClick={handleStart}
                />
              </div>
              <div className="tnb__face tnb__face--back" aria-hidden="true" />
              {/* the board's thickness: its edges stand out of the cover's plane while it swings */}
              <div className="tnb__edge tnb__edge--side" aria-hidden="true" />
              <div className="tnb__edge tnb__edge--top" aria-hidden="true" />
              <div className="tnb__edge tnb__edge--bottom" aria-hidden="true" />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
