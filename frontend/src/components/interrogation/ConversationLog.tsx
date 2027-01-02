import { useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { useLanguage } from '../../contexts/languageCtx'
import type { Message } from '../../types'
import { useScenario } from '../../contexts/scenarioCtx'
import { DetectiveMark } from '../ui/Noir'
import './ConversationLog.css'

/** 会話ログ: a small strip by default (the input needs the room); 「詳細を確認」 opens it up. */
export default function ConversationLog({ messages, suspectId, suspectName }: {
  messages: Message[]
  suspectId: string
  suspectName: string
}) {
  const { t, tt } = useLanguage()
  const { faceIcon } = useScenario()
  const [expanded, setExpanded] = useState(false)
  const endRef = useRef<HTMLDivElement>(null)
  const suspectIcon = faceIcon(suspectId)

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, expanded])

  return (
    <>
      <button className="iv__side-head" onClick={() => setExpanded(v => !v)}>
        <span className="nr-section-title__ja">{t('interro.log')}</span>
        <span className="iv__side-more">
          {expanded ? tt('小さくする', 'Collapse') : tt('詳細を確認', 'View all')}
          {expanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
        </span>
      </button>

      <div className={`iv__log${expanded ? '' : ' is-compact'}`}>
        {messages.length === 0 && <p className="iv__muted">{tt('まだ会話がない', 'No messages yet')}</p>}
        {messages.map((msg, i) => (
          msg.role === 'system' ? (
            <p key={i} className="iv__log-system">{msg.text}</p>
          ) : (
            <div key={i} className={`iv__log-entry is-${msg.role}`}>
              <span className="iv__log-avatar">
                {msg.role === 'player'
                  ? <DetectiveMark size={18} />
                  : suspectIcon ? <img src={suspectIcon} alt="" /> : suspectName.charAt(0)}
              </span>
              <div>
                <span className="iv__log-role">{msg.role === 'player' ? t('interro.detective') : suspectName}</span>
                <p>{msg.presentedItemId ? `${t('interro.present.fmt')}${msg.text}` : msg.text}</p>
              </div>
            </div>
          )
        ))}
        <div ref={endRef} />
      </div>
    </>
  )
}
