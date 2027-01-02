import { useScenario } from '../../contexts/scenarioCtx'
import { EXPRESSIONS, type Expression } from '../../utils/portraits'
import './SuspectPortrait.css'

/** The suspect's portrait. */
export default function SuspectPortrait({ suspectId, expression }: { suspectId: string; expression: Expression }) {
  const { portrait } = useScenario()
  return (
    <div className="iv__portrait" aria-hidden="true">
      {/* All expressions stay mounted so switching is an instant cross-fade */}
      {EXPRESSIONS.map(expr => (
        <img
          key={expr}
          src={portrait(suspectId, expr)}
          alt=""
          className={`iv__portrait-img${expr === expression ? '' : ' is-hidden'}`}
        />
      ))}
    </div>
  )
}
