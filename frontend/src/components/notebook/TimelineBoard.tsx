import { useMemo, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { useCaseNotes, type TimelineEntry } from '../../contexts/caseNotesCtx'
import { suspectIconUrl } from '../../utils/portraits'
import { useLanguage } from '../../contexts/languageCtx'
import { useScenario } from '../../contexts/scenarioCtx'
import { parseClock, formatClock } from '../../utils/clockTime'
import './TimelineBoard.css'

// Lane key for entries with no person picked (TimelineEntry.suspectId undefined)
const UNASSIGNED = '__none__'
// Column key for entries whose time is empty or can't be read
const UNTIMED = -1

/**
 * タイムライン: one lane per person across both pages, one column per time
 * written anywhere in the notes (plus the time of the murder, marked in red),
 * so what everyone was doing at the same moment lines up vertically.
 */
export default function TimelineBoard() {
  const { lang } = useLanguage()
  const ja = lang === 'ja'
  const { suspects: getSuspects, scenario } = useScenario()
  const { timeline, addTimelineEntry, updateTimelineEntry, removeTimelineEntry, reorderTimeline } = useCaseNotes()
  const suspects = getSuspects(lang)
  const murderAt = scenario?.murderTime ? parseClock(scenario.murderTime) : null

  const [dragId, setDragId] = useState<string | null>(null)
  const overCardId = useRef<string | null>(null)

  const { columns, cells, hasUnassigned } = useMemo(() => {
    const times = new Set<number>()
    if (murderAt !== null) times.add(murderAt)
    const cells = new Map<string, TimelineEntry[]>()
    let untimed = false
    let hasUnassigned = false
    for (const entry of timeline) {
      const t = parseClock(entry.time) ?? UNTIMED
      if (t === UNTIMED) untimed = true
      else times.add(t)
      const lane = entry.suspectId ?? UNASSIGNED
      if (lane === UNASSIGNED) hasUnassigned = true
      const key = `${lane}|${t}`
      const bucket = cells.get(key)
      if (bucket) bucket.push(entry)
      else cells.set(key, [entry])
    }
    const columns = [...times].sort((a, b) => a - b)
    if (untimed || columns.length === 0) columns.push(UNTIMED)
    return { columns, cells, hasUnassigned }
  }, [timeline, murderAt])

  const lanes = [
    ...suspects.map(s => ({ id: s.id, name: s.name })),
    ...(hasUnassigned || suspects.length === 0 ? [{ id: UNASSIGNED, name: ja ? '人物なし' : 'No one' }] : []),
  ]

  // Dropping a note in a cell moves it to that person and that time
  const dropInto = (lane: string, column: number) => {
    if (!dragId) return
    const entry = timeline.find(e => e.id === dragId)
    if (!entry) return
    const patch: Partial<Omit<TimelineEntry, 'id'>> = { suspectId: lane === UNASSIGNED ? undefined : lane }
    const current = parseClock(entry.time) ?? UNTIMED
    if (column !== current) patch.time = column === UNTIMED ? '' : formatClock(column)
    updateTimelineEntry(entry.id, patch)
    if (overCardId.current && overCardId.current !== dragId) reorderTimeline(dragId, overCardId.current)
    setDragId(null)
    overCardId.current = null
  }

  return (
    <div className="tl">
      <p className="rel-hint">
        {ja
          ? '時刻を書くと、その時刻の列に並びます。メモはドラッグで別の人・別の時刻へ移せます'
          : 'Write a time and the note moves to that column. Drag notes to another person or time'}
      </p>
      <div className="tl-scroll">
        <div className="tl-grid" style={{ gridTemplateColumns: `136px repeat(${columns.length}, 180px)` }}>
          {/* the time axis */}
          <div className="tl-corner" />
          {columns.map(t => (
            <div key={t} className={`tl-tick${t === murderAt ? ' is-murder' : ''}${t === UNTIMED ? ' is-untimed' : ''}`}>
              {t === UNTIMED ? (ja ? '時刻未定' : 'No time') : formatClock(t)}
              {t === murderAt && <small>{ja ? '犯行推定' : 'Murder'}</small>}
            </div>
          ))}

          {lanes.map(lane => {
            const face = suspectIconUrl(lane.id)
            return [
              <div key={`${lane.id}-head`} className="tl-lane-head">
                {face && <img src={face} alt="" />}
                <span>{lane.name}</span>
                <button
                  className="tl-add"
                  onClick={() => addTimelineEntry(lane.id === UNASSIGNED ? undefined : lane.id)}
                  title={ja ? 'この人のメモを足す' : 'Add a note for this person'}
                >
                  {ja ? '＋ 書き足す' : '+ Add'}
                </button>
              </div>,
              ...columns.map(t => (
                <div
                  key={`${lane.id}-${t}`}
                  className={`tl-cell${t === murderAt ? ' is-murder' : ''}`}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => dropInto(lane.id, t)}
                >
                  {(cells.get(`${lane.id}|${t}`) ?? []).map(entry => (
                    <TimelineNote
                      key={entry.id}
                      entry={entry}
                      ja={ja}
                      dragging={dragId === entry.id}
                      onDragStart={() => setDragId(entry.id)}
                      onDragEnd={() => { setDragId(null); overCardId.current = null }}
                      onDragOver={() => { overCardId.current = entry.id }}
                      onChange={(patch) => updateTimelineEntry(entry.id, patch)}
                      onRemove={() => removeTimelineEntry(entry.id)}
                    />
                  ))}
                </div>
              )),
            ]
          })}
        </div>
      </div>
    </div>
  )
}

/** One note: a slip of paper taped into its cell. */
function TimelineNote({
  entry, ja, dragging, onDragStart, onDragEnd, onDragOver, onChange, onRemove,
}: {
  entry: TimelineEntry
  ja: boolean
  dragging: boolean
  onDragStart: () => void
  onDragEnd: () => void
  onDragOver: () => void
  onChange: (patch: Partial<Omit<TimelineEntry, 'id'>>) => void
  onRemove: () => void
}) {
  // The time is committed when the field is left (or Enter): committing on
  // every keystroke would move the note to another column mid-typing.
  const [draftTime, setDraftTime] = useState<string | null>(null)
  const commitTime = () => {
    if (draftTime !== null && draftTime !== entry.time) onChange({ time: draftTime })
    setDraftTime(null)
  }

  return (
    <div
      className={`tl-note${dragging ? ' is-dragging' : ''}`}
      draggable
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragOver={onDragOver}
    >
      <span className="tl-note__tape" aria-hidden />
      <div className="tl-note__row">
        <input
          className="tl-note__time"
          placeholder={ja ? '時刻（例 20:15）' : 'Time (e.g. 20:15)'}
          value={draftTime ?? entry.time}
          onChange={(e) => setDraftTime(e.target.value)}
          onBlur={commitTime}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
        />
        <button className="tl-note__del" onClick={onRemove} title={ja ? '削除' : 'Delete'} aria-label={ja ? '削除' : 'Delete'}>
          <X size={13} />
        </button>
      </div>
      <textarea
        className="tl-note__text"
        placeholder={ja ? '出来事・アリバイなど' : 'What happened, alibi…'}
        value={entry.text}
        onChange={(e) => onChange({ text: e.target.value })}
        rows={2}
      />
    </div>
  )
}
