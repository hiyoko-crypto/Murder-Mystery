import { PortraitSilhouette } from '../ui/Noir'
import { EXPRESSIONS, portraitUrl, type Expression } from '../../utils/portraits'
import './SuspectPortrait.css'

/** The suspect's portrait; a silhouette for a suspect without one. */
export default function SuspectPortrait({ suspectId, expression }: { suspectId: string; expression: Expression }) {
  const hasPortrait = portraitUrl(suspectId, 'neutral') !== undefined
  return (
    <div className="iv__portrait" aria-hidden="true">
      {hasPortrait ? (
        // All expressions stay mounted so switching is an instant cross-fade
        EXPRESSIONS.map(expr => (
          <img
            key={expr}
            src={portraitUrl(suspectId, expr)}
            alt=""
            className={`iv__portrait-img${expr === expression ? '' : ' is-hidden'}`}
          />
        ))
      ) : (
        <PortraitSilhouette height={420} />
      )}
    </div>
  )
}
