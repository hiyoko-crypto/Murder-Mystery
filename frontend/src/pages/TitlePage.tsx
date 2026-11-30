import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLanguage } from '../contexts/LanguageContext'
import { useGame } from '../contexts/GameContext'
import { playSound, startMusic, stopMusic } from '../utils/sound'
import SoundControl from '../components/SoundControl'
import { DetectiveMark, GoldButton, OrnamentDivider } from '../components/ui/Noir'
import type { Lang } from '../i18n'
import './TitlePage.css'

const LANGS: { value: Lang; label: string }[] = [
  { value: 'ja', label: '日本語' },
  { value: 'en', label: 'English' },
]

/** The cover swings open (matches the CSS), the notebook fades away, and the scenario desk is already behind it. */
const OPEN_MS = 1300
const LEAVE_MS = 450

export default function TitlePage() {
  const navigate = useNavigate()
  const { lang, setLang } = useLanguage()
  const { resetGame } = useGame()
  const [opening, setOpening] = useState(false)
  const [leaving, setLeaving] = useState(false)

  // The title has its own music; it fades out as the notebook opens (and if the player leaves)
  useEffect(() => {
    startMusic('title')
    return () => stopMusic(900)
  }, [])

  const handleStart = () => {
    if (opening) return
    setOpening(true)
    playSound('paper')
    stopMusic(1200)
    const reset = resetGame() // runs while the cover opens
    setTimeout(() => setLeaving(true), OPEN_MS)
    setTimeout(async () => {
      await reset
      navigate('/scenario-select') // same desk behind both screens: no cut
    }, OPEN_MS + LEAVE_MS)
  }

  return (
    <div className="noir">
      <div className="nr-scene nr-desk title">
        <SoundControl className="title__sound" />

        {/* The case notebook, closed on the desk. Starting the game opens its cover. */}
        <div className={`tnb${opening ? ' is-open' : ''}${leaving ? ' is-leaving' : ''}`}>
          <div className="tnb__book">
            <div className="tnb__page" aria-hidden="true" />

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
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
