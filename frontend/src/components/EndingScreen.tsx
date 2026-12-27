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
  /** Out of indictments: the paper reports the case as unsolved, with why the reasoning failed */
  defeat?: { reasons: string[] }
}

/** The ending: the front page of the morning paper, spun onto the desk, with a "solved" stamp. */
export default function EndingScreen({ suspectName, portrait, confession, message, defeat }: Props) {
  const navigate = useNavigate()
  const { lang, tt, t } = useLanguage()
  const { scenario, victimName: getVictimName } = useScenario()
  const victimName = getVictimName(lang)
  const victimPhoto = scenario?.victim ? suspectIconUrl(scenario.victim.id) : undefined

  return (
    <div className="noir">
      <div className="nr-scene nr-desk ending">
        <Atmosphere mood="calm" />
        <main className="ending__main">
          <article className="paper">
            <header className="paper__top">
              <span aria-hidden="true" />
              <span>— LATE EDITION —</span>
              <span>ONE PENNY</span>
            </header>

            <h1 className="paper__masthead">The Daily Chronicle</h1>
            <div className="paper__rule" />

            <span className="paper__kicker">{defeat ? tt('未解決', 'UNSOLVED') : tt('自白', 'CONFESSION')}</span>
            <h2 className="paper__headline">
              {defeat ? tt('真犯人、逃亡中', 'KILLER ON THE RUN') : tt('犯人、ついに自白', 'CULPRIT CONFESSES')}
            </h2>
            <p className="paper__deck">
              {defeat
                ? tt('事件は迷宮入り — 探偵は犯人を見抜けず', 'Case unsolved: the detective failed to name the killer')
                : tt(`事件は解決 — ${suspectName}、殺人を認める`, `Case solved: ${suspectName} admits to the murder`)}
            </p>
            <div className="paper__rule paper__rule--thin" />

            <div className="paper__columns">
              {(victimPhoto || portrait || defeat) && (
                <div className="paper__photos">
                  {victimPhoto && (
                    <figure className="paper__photo paper__photo--victim">
                      <img src={victimPhoto} alt={victimName} />
                      <figcaption>{tt(`故 ${victimName}`, `The late ${victimName}`)}</figcaption>
                    </figure>
                  )}
                  {defeat && (
                    <figure className="paper__photo">
                      <span className="paper__unknown" aria-hidden="true"><span>?</span></span>
                      <figcaption>{tt('容疑者（未特定）', 'Suspect (unidentified)')}</figcaption>
                    </figure>
                  )}
                  {!defeat && portrait && (
                    <figure className="paper__photo">
                      <img src={portrait} alt={suspectName} />
                      <figcaption>{lang === 'ja' ? `${suspectName}（自白）` : `${suspectName} (confessed)`}</figcaption>
                    </figure>
                  )}
                </div>
              )}
              {defeat && defeat.reasons.length > 0 && (
                <div className="paper__reasons">
                  <h3 className="paper__subhead">{tt('敗因', 'WHY IT FAILED')}</h3>
                  <ul>{defeat.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
                </div>
              )}
              {!defeat && confession && (
                <blockquote className="paper__confession">
                  <span className="paper__confession-label">{tt('本人の言葉', 'IN THE CONFESSION')}</span>
                  <p>「{confession}」</p>
                </blockquote>
              )}
              <h3 className="paper__subhead">{tt('事件の真相', 'THE TRUTH OF THE CASE')}</h3>
              <p className="paper__story">{message}</p>
            </div>

            <footer className="paper__foot">— {defeat ? tt('捜査は打ち切られた', 'THE INVESTIGATION WAS CLOSED') : tt('事件は幕を閉じた', 'CASE CLOSED')} —</footer>
            <span className={`ending__stamp${lang === 'en' ? ' is-en' : ''}`} aria-hidden="true">{defeat ? tt('迷宮入り', 'UNSOLVED') : tt('事件解決', 'CASE SOLVED')}</span>
          </article>
        </main>

        <div className="ending__actions">
          <GoldButton size="lg" variant="primary" label={t('ending.toTitle')} chevron onClick={() => navigate('/')} />
        </div>
      </div>
    </div>
  )
}
