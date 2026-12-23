import { useId } from 'react'
import GavelIcon from './ui/GavelIcon'
import { penCenterline, penOutline, type PenSegment } from '../utils/penStroke'
import { useLanguage } from '../contexts/languageCtx'
import { DIFFICULTIES, type Difficulty } from '../utils/difficulty'
import './DifficultyCard.css'

// The circle drawn around the chosen difficulty: starts low on the left, goes round, and lifts off with a thin tail
const PEN_START: [number, number] = [15, 41]
const PEN_SEGMENTS: PenSegment[] = [
  { c1: [6, 22], c2: [28, 6], to: [52, 5] },
  { c1: [80, 4], c2: [96, 18], to: [93, 33] },
  { c1: [90, 50], c2: [66, 58], to: [44, 57] },
  { c1: [34, 58], c2: [22, 55], to: [15, 49] },
]
const PEN_SHAPE = penOutline(PEN_START, PEN_SEGMENTS, 2.8)
const PEN_LINE = penCenterline(PEN_START, PEN_SEGMENTS)

/** A note clipped to the case list: how many times the detective may file an indictment. */
export default function DifficultyCard({ value, onChange, disabled }: {
  value: Difficulty
  onChange: (d: Difficulty) => void
  disabled?: boolean
}) {
  const { lang, tt } = useLanguage()
  const maskId = useId()
  return (
    <aside className="diff" role="radiogroup" aria-label={tt('難易度', 'Difficulty')}>
      <h3 className="diff__title">{tt('難易度', 'DIFFICULTY')}</h3>
      <p className="diff__note">{tt('※起訴できる回数（木槌の数）が異なります', '* Indictments allowed (number of gavels)')}</p>
      <div className="diff__options">
        {DIFFICULTIES.map(d => (
          <button
            key={d.id}
            role="radio"
            aria-checked={value === d.id}
            className={`diff__option${value === d.id ? ' is-chosen' : ''}`}
            disabled={disabled}
            onClick={() => onChange(d.id)}
          >
            {value === d.id && (
              <svg className="diff__pen" viewBox="0 0 100 60" preserveAspectRatio="none" aria-hidden="true">
                <mask id={maskId} maskUnits="userSpaceOnUse" x="-10" y="-10" width="120" height="80">
                  <path d={PEN_LINE} pathLength="1" />
                </mask>
                <path d={PEN_SHAPE} mask={`url(#${maskId})`} />
              </svg>
            )}
            <b>{lang === 'ja' ? d.ja : d.en}</b>
            <span className="diff__count">{tt(`起訴 ${d.attempts}回まで`, `Up to ${d.attempts}`)}</span>
            <span className="diff__gavels" aria-hidden="true">
              {Array.from({ length: d.attempts }, (_, i) => <GavelIcon key={i} size={24} />)}
            </span>
          </button>
        ))}
      </div>
    </aside>
  )
}
