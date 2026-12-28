import { X } from 'lucide-react'
import { useLanguage } from '../../contexts/languageCtx'
import { useSceneTransition } from '../../contexts/sceneTransitionContext'
import type { Suspect } from '../../types'
import { suspectAvatarEmoji } from '../../utils/avatar'
import { portraitUrl } from '../../utils/portraits'
import { Panel, SectionTitle } from '../ui/Noir'
import './TalkPanel.css'

/** 「容疑者と話す」: the people in this place, as cards; picking one walks up to them. */
export default function TalkPanel({ suspects, onClose }: { suspects: Suspect[]; onClose: () => void }) {
  const { lang, t, tt } = useLanguage()
  const { go } = useSceneTransition()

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
          {suspects.map((suspect) => {
            const portrait = portraitUrl(suspect.id, 'neutral')
            return (
              <button key={suspect.id} className="loc-card" onClick={() => go(`/interrogate/${suspect.id}`, 'step')}>
                <span className="loc-card__img">
                  {portrait ? <img src={portrait} alt="" /> : suspectAvatarEmoji(suspect.bio, suspect.id)}
                </span>
                <span className="loc-card__name">{suspect.name}</span>
              </button>
            )
          })}
        </div>
      </Panel>
    </div>
  )
}
