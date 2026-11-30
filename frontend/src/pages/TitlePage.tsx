import { useEffect, useState } from 'react'
import { useLanguage } from '../contexts/LanguageContext'
import { useGame } from '../contexts/GameContext'
import { useSceneTransition } from '../contexts/sceneTransitionContext'
import { BG_LIBRARY } from '../utils/backgroundMatch'
import { playSound, startMusic, stopMusic } from '../utils/sound'
import SoundControl from '../components/SoundControl'
import { DetectiveMark, GoldButton, OrnamentDivider } from '../components/ui/Noir'
import type { Lang } from '../i18n'
import './TitlePage.css'

// A study / library photo until a dedicated title illustration exists.
const titleBg = BG_LIBRARY.find(b => b.keywords.includes('study'))?.url ?? BG_LIBRARY[0].url

const LANGS: { value: Lang; label: string }[] = [
  { value: 'ja', label: '日本語' },
  { value: 'en', label: 'English' },
]

/** How long the cover takes to swing open before the next screen comes up (matches the CSS). */
const OPEN_MS = 1300

export default function TitlePage() {
  const { go } = useSceneTransition()
  const { lang, setLang } = useLanguage()
  const { resetGame } = useGame()
  const [opening, setOpening] = useState(false)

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
    setTimeout(async () => {
      await reset
      go('/scenario-select', 'fade')
    }, OPEN_MS)
  }

  return (
    <div className="noir">
      <div className="nr-scene title" style={{ backgroundImage: `url(${titleBg})` }}>
        <SoundControl className="title__sound" />

        {/* The case notebook, closed on the desk. Starting the game opens its cover. */}
        <div className={`tnb${opening ? ' is-open' : ''}`}>
          <div className="tnb__book">
            <div className="tnb__page" aria-hidden="true" />
            <span className="tnb__ribbon" aria-hidden="true" />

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
