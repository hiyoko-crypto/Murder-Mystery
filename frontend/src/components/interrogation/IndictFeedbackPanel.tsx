import { useLanguage } from '../../contexts/languageCtx'
import type { FeedbackPoint, IndictFeedback } from '../../api/examine'
import GavelIcon from '../ui/GavelIcon'
import './IndictFeedbackPanel.css'

function PointList({ className, title, points }: { className: string; title: string; points: FeedbackPoint[] }) {
  if (points.length === 0) return null
  return (
    <section className={`ifp__block ${className}`}>
      <h3>{title}</h3>
      <ul>
        {points.map((p, i) => <li key={i}>{p.detail}</li>)}
      </ul>
    </section>
  )
}

/** The indictment was turned down but the case goes on: a sheet of paper in the middle of the screen says what was
 *  wrong, what was right and what was missing, with the indictments left stamped in the corner. No scores, and no
 *  facts or clues by name: those are for the newspaper once the case is lost (EndingScreen). */
export default function IndictFeedbackPanel({ feedback, max, remaining, onClose }: {
  feedback: IndictFeedback
  max: number
  remaining: number
  onClose: () => void
}) {
  const { lang, tt } = useLanguage()
  return (
    <div className="nr-scrim ifp-scrim" role="dialog" aria-modal="true" aria-label={tt('真実には、まだ遠い', 'Still short of the truth')}>
      <article className="ifp">
        <div className="ifp__page">
          <header className={`ifp__head${lang === 'en' ? ' is-en' : ''}`}>
            <h2>{tt('真実には、まだ遠い', 'Still Short of the Truth')}</h2>
            <div className="ifp__stamp" aria-label={tt(`残り ${remaining} 回`, `${remaining} left`)}>
              <span className="ifp__stamp-top">
                <small>{tt('残り', 'LEFT')}</small>
                <b>{remaining}</b>
                <small>{tt('回', '')}</small>
              </span>
              <span className="ifp__stamp-gavels" aria-hidden="true">
                {Array.from({ length: max }, (_, i) => (
                  <GavelIcon key={i} size={34} className={i < remaining ? '' : 'is-used'} />
                ))}
              </span>
            </div>
          </header>

          <div className="ifp__body">
            <PointList className="is-wrong" title={tt('誤っていた点', 'What was wrong')} points={feedback.wrong_points} />
            <PointList className="is-passed" title={tt('合っていた点', 'What was right')} points={feedback.passed_points} />
            <PointList className="is-missing" title={tt('根拠の不足', 'Missing grounds')} points={feedback.missing_points} />
          </div>

          <footer className="ifp__foot">
            <button className="nr-sheet-btn" onClick={onClose}>{tt('捜査に戻る', 'Back to the investigation')}</button>
          </footer>
        </div>
      </article>
    </div>
  )
}
