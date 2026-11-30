import { useEffect, useMemo, useState } from 'react'
import { Loader2, Users } from 'lucide-react'
import { fetchScenarioList, selectScenario, type ScenarioListEntry } from '../api/scenario'
import { bakedBriefing } from '../api/examine'
import scenarioCards from '../data/scenarioCards.json'
import { useScenario } from '../contexts/ScenarioContext'
import { useGame } from '../contexts/GameContext'
import { useLanguage } from '../contexts/LanguageContext'
import { matchBackground, thumbnailUrl } from '../utils/backgroundMatch'
import { playSound } from '../utils/sound'
import './ScenarioBook.css'

// Fallback label from the filename when a scenario has no baked briefing yet
// ("z_" prefixes only exist to push a scenario down the backend's default sort).
function scenarioLabel(id: string): string {
  const cleaned = id.replace(/^z_/i, '').replace(/_/g, ' ').trim()
  return cleaned.replace(/\b\w/g, (c) => c.toUpperCase())
}

// The notebook lists this many cases; the ones without a scenario yet say COMING SOON.
const SLOTS = 6

/** The case list written on the open notebook's page. Picking one loads that scenario, then
 *  calls `onPicked` so the caller can close the notebook and move on to the case file. */
export default function ScenarioBook({ onPicked }: { onPicked: () => void }) {
  const { refetchScenario } = useScenario()
  const { refetchState } = useGame()
  const { lang, tt } = useLanguage()

  const [scenarios, setScenarios] = useState<ScenarioListEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [chosen, setChosen] = useState<string | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    fetchScenarioList()
      .then(setScenarios)
      .catch(() => setError(true))
      .finally(() => setLoading(false))
  }, [])

  // Row text and thumbnail only depend on the list and the language
  const cards = useMemo(() => scenarios.map((s) => {
    const info = bakedBriefing(s.id, lang)
    const card = (scenarioCards as Record<string, { bg?: string } & Record<string, { tagline?: string }>>)[s.id]
    // Hand-written tagline and thumbnail hint win over the briefing's raw setting text
    const tagline = card?.[lang]?.tagline ?? info?.setting
    const thumb = thumbnailUrl(matchBackground(card?.bg ?? info?.scene ?? s.id, card?.bg ? '' : info?.setting ?? '').url)
    return { ...s, info, thumb, tagline }
  }), [scenarios, lang])

  const handleSelect = async (id: string) => {
    if (chosen) return
    setChosen(id)
    playSound('paper')
    const lift = new Promise(resolve => setTimeout(resolve, 650)) // let the picked row stand out first
    try {
      await selectScenario(id)
      // ScenarioContext/GameContext cache data fetched before a scenario was picked:
      // refresh both so the rest of the game reflects the newly selected scenario.
      await Promise.all([refetchScenario(), refetchState(), lift])
      onPicked()
    } catch {
      setError(true)
      setChosen(null)
    }
  }

  const number = (i: number) => String(i + 1).padStart(2, '0')

  return (
    <div className={`sbk${chosen ? ' has-chosen' : ''}`}>
      <h2 className="sbk__head">{tt('事件ファイル', 'CASE FILES')}</h2>

      {loading && <p className="sbk__msg"><Loader2 size={18} className="nr-spin" /> {tt('読み込み中…', 'Loading…')}</p>}
      {error && <p className="sbk__msg is-error">{tt('シナリオの取得に失敗しました', 'Could not load scenarios')}</p>}

      {!loading && (
        <ol className="sbk__list">
          {cards.map(({ info, thumb, tagline, ...s }, i) => (
            <li key={s.id}>
              <button
                className={`sbk__row${chosen === s.id ? ' is-chosen' : ''}`}
                onClick={() => handleSelect(s.id)}
                disabled={chosen !== null}
              >
                <span className="sbk__no">{number(i)}</span>
                <span className="sbk__photo"><span style={{ backgroundImage: `url(${thumb})` }} /></span>
                <span className="sbk__text">
                  <b className="sbk__title">{info?.title ?? scenarioLabel(s.id)}</b>
                  {tagline && <span className="sbk__tag">{tagline}</span>}
                </span>
                {info && (
                  <span className="sbk__suspects" title={tt('容疑者', 'Suspects')}>
                    <Users size={15} /> {info.suspects.length}
                  </span>
                )}
              </button>
            </li>
          ))}
          {Array.from({ length: Math.max(0, SLOTS - cards.length) }, (_, k) => (
            <li key={`soon-${k}`} className="sbk__row sbk__row--soon" aria-hidden="true">
              <span className="sbk__no">{number(cards.length + k)}</span>
              <span className="sbk__soon">COMING SOON</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
