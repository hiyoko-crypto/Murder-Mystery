import GavelIcon from '../ui/GavelIcon'
import { useLanguage } from '../../contexts/languageCtx'
import './AttemptsMark.css'

/** Indictments left, as gavels: the ones already used are dark, the ones left are gold. */
export default function AttemptsMark({ max, remaining }: { max: number; remaining: number }) {
  const { tt } = useLanguage()
  return (
    <span className="atm" title={tt(`残り提出回数 ${remaining} 回`, `${remaining} submission${remaining === 1 ? '' : 's'} left`)}>
      <span className="atm__label">{tt('残り提出回数', 'Submissions left')}</span>
      {Array.from({ length: max }, (_, i) => (
        <GavelIcon key={i} size={20} className={i < remaining ? 'atm__gavel' : 'atm__gavel is-used'} />
      ))}
    </span>
  )
}
