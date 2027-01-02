import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertTriangle, ChevronLeft, ChevronRight, FilePlus2, Loader2, Users } from 'lucide-react'
import { fetchScenarioList, selectScenario, type ScenarioListEntry } from '../api/scenario'
import { knownBriefing } from '../api/examine'
import scenarioCards from '../data/scenarioCards.json'
import { playCue } from '../utils/sound'
import { useScenario } from '../contexts/scenarioCtx'
import { useGame } from '../contexts/gameCtx'
import { useLanguage } from '../contexts/languageCtx'
import { matchBackground, thumbnailUrl } from '../utils/backgroundMatch'
import { generatedBackground } from '../utils/generatedBackgrounds'
import { attemptsFor } from '../utils/difficulty'
import DifficultyCard from './DifficultyCard'
import GenerationSheet from './generation/GenerationSheet'
import { useScenarioGeneration } from './generation/useScenarioGeneration'
import './ScenarioBook.css'

// Fallback label from the filename when a scenario has no baked briefing yet
// ("z_" prefixes only exist to push a scenario down the backend's default sort).
function scenarioLabel(id: string): string {
  const cleaned = id.replace(/^z_/i, '').replace(/_/g, ' ').trim()
  return cleaned.replace(/\b\w/g, (c) => c.toUpperCase())
}

/** Each page has room for three cases, but the difficulty card covers the last place on the right page. */
const PER_LEFT = 3
const PER_SPREAD = PER_LEFT + 2

interface Row {
  /** undefined = an empty slot ("COMING SOON") */
  id?: string
  title?: string
  suspectCount?: number | null
  thumb?: string
  tagline?: string
}

/** The case list written on the two open pages of the notebook (three cases on the left, two on the right). Picking one loads
 *  that scenario, then calls `onPicked` so the caller can close the notebook and move on to the case file.
 *  Rendered into the book's own coordinate space, so the left page sits over the pile of turned pages. */
export default function ScenarioBook({ onPicked }: { onPicked: () => void }) {
  const { refetchScenario } = useScenario()
  const { refetchState, difficulty, setDifficulty } = useGame()
  const { lang, tt } = useLanguage()

  const [scenarios, setScenarios] = useState<ScenarioListEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [chosen, setChosen] = useState<string | null>(null)
  const [error, setError] = useState(false)
  const [spread, setSpread] = useState(0)
  const generation = useScenarioGeneration()
  const { dismiss: dismissGeneration } = generation
  const [sheetOpen, setSheetOpen] = useState(false)
  // Cases made while this list has been open: marked NEW
  const [newIds, setNewIds] = useState<string[]>([])

  // Loaded at first, and again when a generated case has been added
  const madeId = generation.phase === 'succeeded' ? generation.job?.scenario_id : undefined
  useEffect(() => {
    let cancelled = false
    fetchScenarioList()
      .then(list => {
        if (cancelled) return
        setScenarios(list)
        setError(false)
        if (madeId) setNewIds(ids => (ids.includes(madeId) ? ids : [...ids, madeId]))
      })
      .catch(() => { if (!cancelled) setError(true) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [madeId])

  // Row text and thumbnail only depend on the list and the language; the rows are padded with
  // empty slots up to whole spreads (at least one).
  const rows: Row[] = useMemo(() => {
    const real: Row[] = scenarios.map((s) => {
      const info = knownBriefing(s.id, lang)
      const card = (scenarioCards as Record<string, { bg?: string; photo?: string } & Record<string, { tagline?: string }>>)[s.id]
      // Hand-written tagline and thumbnail hint win over the briefing's raw setting text
      const tagline = card?.[lang]?.tagline ?? info?.setting ?? s.setting ?? undefined
      // The case's picture is a generated picture of its setting (card.photo = "<scenarioId>/<locationId>");
      // without one, the photo matched by keywords
      const [photoScenario, photoLocation] = (card?.photo ?? '/').split('/')
      const thumb = generatedBackground(photoScenario, photoLocation)
        ?? thumbnailUrl(matchBackground(card?.bg ?? info?.scene ?? s.title ?? s.id, card?.bg ? '' : info?.setting ?? s.setting ?? '').url)
      return {
        id: s.id,
        title: info?.title ?? s.title ?? scenarioLabel(s.id),
        suspectCount: info?.suspects.length ?? s.suspect_count,
        thumb,
        tagline,
      }
    })
    const total = Math.max(1, Math.ceil(real.length / PER_SPREAD)) * PER_SPREAD
    return [...real, ...Array.from({ length: total - real.length }, (): Row => ({}))]
  }, [scenarios, lang])

  const spreadCount = rows.length / PER_SPREAD
  const first = spread * PER_SPREAD
  const leftRows = rows.slice(first, first + PER_LEFT)
  const rightRows = rows.slice(first + PER_LEFT, first + PER_SPREAD)

  const closeSheet = useCallback(() => {
    setSheetOpen(false)
    if (!madeId) return
    // Put the finished job away and open the page the new case is on
    const index = scenarios.findIndex(s => s.id === madeId)
    if (index >= 0) setSpread(Math.floor(index / PER_SPREAD))
    dismissGeneration()
  }, [madeId, scenarios, dismissGeneration])

  const handleSelect = async (id: string) => {
    if (chosen) return
    setChosen(id)
    playCue('bookPaper')
    const lift = new Promise(resolve => setTimeout(resolve, 650)) // let the picked row stand out first
    try {
      await selectScenario(id, attemptsFor(difficulty))
      // ScenarioContext/GameContext cache data fetched before a scenario was picked:
      // refresh both so the rest of the game reflects the newly selected scenario.
      // The game state is not waited for: right after a switch the backend translates
      // it (can take ~20 s in Japanese), and the case file does not need it; it is
      // ready long before the player reaches the scene.
      void refetchState()
      await Promise.all([refetchScenario(), lift])
      onPicked()
    } catch {
      setError(true)
      setChosen(null)
    }
  }

  const renderRow = (row: Row, index: number) => {
    const number = String(index + 1).padStart(2, '0')
    if (!row.id) {
      return (
        <li key={`slot-${index}`} className="sbk__row sbk__row--soon" aria-hidden="true">
          <span className="sbk__no">{number}</span>
          <span className="sbk__soon">COMING SOON</span>
        </li>
      )
    }
    const id = row.id
    return (
      <li key={id}>
        <button
          className={`sbk__row${chosen === id ? ' is-chosen' : ''}`}
          onClick={() => handleSelect(id)}
          disabled={chosen !== null}
        >
          <span className="sbk__no">{number}</span>
          <span className="sbk__photo"><span style={{ backgroundImage: `url(${row.thumb})` }} /></span>
          <span className="sbk__text">
            <b className="sbk__title">{newIds.includes(id) && <em className="sbk__new">NEW</em>}{row.title}</b>
            {row.tagline && <span className="sbk__tag">{row.tagline}</span>}
          </span>
          {row.suspectCount != null && (
            <span className="sbk__suspects" title={tt('容疑者', 'Suspects')}>
              <Users size={15} /> {row.suspectCount}
            </span>
          )}
        </button>
      </li>
    )
  }

  // The button also says how a generation is going while its sheet is closed
  const { job } = generation
  const makeIcon = {
    idle: <FilePlus2 size={18} />,
    running: <Loader2 size={18} className="nr-spin" />,
    succeeded: <FilePlus2 size={18} />,
    failed: <AlertTriangle size={18} />,
  }[generation.phase]
  const makeLabel = {
    idle: tt('新しい事件を作る', 'Make a new case'),
    running: tt('事件を生成中…', 'Making a case…') + (job ? ` ${job.completed_steps}/${job.total_steps}` : ''),
    succeeded: tt('新しい事件ができました', 'A new case is ready'),
    failed: tt('生成に失敗しました（確認する）', 'Generation failed (see why)'),
  }[generation.phase]

  const page = (side: 'left' | 'right', list: Row[], offset: number) => (
    <section className={`sbk sbk--${side}${chosen ? ' has-chosen' : ''}`}>
      <h2 className="sbk__head">{side === 'left' ? tt('事件ファイル', 'CASE FILES') : ' '}</h2>
      <ol className="sbk__list">
        {list.map((row, i) => renderRow(row, first + offset + i))}
        {side === 'right' && <li className="sbk__row is-blank" aria-hidden="true" />}
      </ol>
      {side === 'left' && (
        <div className="sbk__foot">
          <button className={`sbk__make is-${generation.phase}`} onClick={() => setSheetOpen(true)} disabled={chosen !== null}>
            {makeIcon}<span>{makeLabel}</span>
          </button>
          {spreadCount > 1 && (
            <div className="sbk__pager">
              <button onClick={() => setSpread(spread - 1)} disabled={spread === 0} aria-label={tt('前のページ', 'Previous page')}><ChevronLeft size={18} /></button>
              <span>{spread + 1} / {spreadCount}</span>
              <button onClick={() => setSpread(spread + 1)} disabled={spread === spreadCount - 1} aria-label={tt('次のページ', 'Next page')}><ChevronRight size={18} /></button>
            </div>
          )}
        </div>
      )}
    </section>
  )

  if (loading) {
    return <section className="sbk sbk--right"><p className="sbk__msg"><Loader2 size={18} className="nr-spin" /> {tt('読み込み中…', 'Loading…')}</p></section>
  }

  return (
    <>
      {error && <p className="sbk__msg is-error sbk__error">{tt('シナリオの取得に失敗しました', 'Could not load scenarios')}</p>}
      {page('left', leftRows, 0)}
      {page('right', rightRows, PER_LEFT)}
      <DifficultyCard value={difficulty} onChange={setDifficulty} disabled={chosen !== null} />
      {sheetOpen && (
        <GenerationSheet generation={generation} newTitle={scenarios.find(s => s.id === madeId)?.title ?? undefined} onClose={closeSheet} />
      )}
    </>
  )
}
