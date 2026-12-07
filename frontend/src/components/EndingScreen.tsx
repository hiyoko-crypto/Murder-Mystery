import { useNavigate } from 'react-router-dom'
import { useLanguage } from '../contexts/languageCtx'
import { useScenario } from '../contexts/scenarioCtx'
import { suspectIconUrl } from '../utils/portraits'
import { GoldButton } from './ui/Noir'
import './EndingScreen.css'
import Atmosphere from './Atmosphere'

interface Props {
  suspectName: string
  /** The culprit's portrait (resigned expression), if the scenario has one */
  portrait?: string
  /** What the culprit said when confessing */
  confession?: string
  /** The explanation text from the solution */
  message: string
}

/** The ending: the front page of the morning paper, spun onto the desk, with a "solved" stamp. */
export default function EndingScreen({ suspectName, portrait, confession, message }: Props) {
  const navigate = useNavigate()
  const { lang, tt, t } = useLanguage()
  const { scenario } = useScenario()
  const victim = scenario?.victim
  const victimName = victim
    ? (lang === 'ja' ? scenario?.displayNamesJa?.[victim.name] : undefined) ?? victim.name
    : ''
  const victimPhoto = victim ? suspectIconUrl(victim.id) : undefined

  return (
    <div className="noir">
      <div className="nr-scene nr-desk ending">
        <Atmosphere mood="calm" />
        <main className="ending__main">
          <article className="paper">
            <header className="paper__top">
              <span>{tt('朝刊', 'MORNING EDITION')}</span>
              <span>— LATE EDITION —</span>
              <span>ONE PENNY</span>
            </header>

            <h1 className="paper__masthead">The Daily Chronicle</h1>
            <div className="paper__rule" />

            <span className="paper__kicker">{tt('自白', 'CONFESSION')}</span>
            <h2 className="paper__headline">
              {tt('犯人、ついに自白', 'CULPRIT CONFESSES')}
            </h2>
            <p className="paper__deck">
              {tt(`事件は解決 — ${suspectName}、殺人を認める`, `Case solved: ${suspectName} admits to the murder`)}
            </p>
            <div className="paper__rule paper__rule--thin" />

            <div className="paper__columns">
              {(victimPhoto || portrait) && (
                <div className="paper__photos">
                  {victimPhoto && (
                    <figure className="paper__photo paper__photo--victim">
                      <img src={victimPhoto} alt={victimName} />
                      <figcaption>{tt(`故 ${victimName}`, `The late ${victimName}`)}</figcaption>
                    </figure>
                  )}
                  {portrait && (
                    <figure className="paper__photo">
                      <img src={portrait} alt={suspectName} />
                      <figcaption>{lang === 'ja' ? `${suspectName}（自白）` : `${suspectName} (confessed)`}</figcaption>
                    </figure>
                  )}
                </div>
              )}
              {confession && (
                <blockquote className="paper__confession">
                  <span className="paper__confession-label">{tt('本人の言葉', 'IN THE CONFESSION')}</span>
                  <p>「{confession}」</p>
                </blockquote>
              )}
              <h3 className="paper__subhead">{tt('事件の真相', 'THE TRUTH OF THE CASE')}</h3>
              <p className="paper__story">{message}</p>
            </div>

            <footer className="paper__foot">— {tt('事件は幕を閉じた', 'CASE CLOSED')} —</footer>
          </article>

          <span className="ending__stamp" aria-hidden="true">{tt('事件解決', 'CASE SOLVED')}</span>
        </main>

        <div className="ending__actions">
          <GoldButton size="lg" variant="primary" label={t('ending.toTitle')} chevron onClick={() => navigate('/')} />
        </div>
      </div>
    </div>
  )
}
