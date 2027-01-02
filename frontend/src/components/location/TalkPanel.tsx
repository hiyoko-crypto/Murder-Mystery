import { X } from 'lucide-react'
import { useLanguage } from '../../contexts/languageCtx'
import { useSceneTransition } from '../../contexts/sceneTransitionContext'
import type { Suspect } from '../../types'
import { useScenario } from '../../contexts/scenarioCtx'
import { Panel, SectionTitle } from '../ui/Noir'
import './TalkPanel.css'

/** 「容疑者と話す」: the people in this place, as cards; picking one walks up to them. */
export default function TalkPanel({ suspects, onClose }: { suspects: Suspect[]; onClose: () => void }) {
  const { lang, t, tt } = useLanguage()
  const { go } = useSceneTransition()
  const { portrait } = useScenario()

  return (
    <div className="loc__stage">
      <Panel className="loc__stage-panel">
        <div className="loc__stage-head">
          <SectionTitle ja={tt('話す相手を選ぶ', 'Who to talk to')} en={lang === 'ja' ? 'Talk' : undefined} />
          <button className="nr-close" onClick={onClose} aria-label={tt('閉じる', 'Close')}>
            <X size={16} />
          </button>
        </div>
        <div className="loc__cards">
          {suspects.length === 0 && <p className="loc__stage-msg">{t('loc.nobody')}</p>}
          {suspects.map((suspect) => (
            <button key={suspect.id} className="loc-card" onClick={() => go(`/interrogate/${suspect.id}`, 'step')}>
              <span className="loc-card__img">
                <img src={portrait(suspect.id, 'neutral')} alt="" />
              </span>
              <span className="loc-card__name">{suspect.name}</span>
            </button>
          ))}
        </div>
      </Panel>
    </div>
  )
}
