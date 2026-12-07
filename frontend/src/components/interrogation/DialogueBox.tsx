import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import { useLanguage } from '../../contexts/languageCtx'
import type { Message } from '../../types'
import { Panel } from '../ui/Noir'
import './DialogueBox.css'

/** The box under the portrait: what the detective just said, then the suspect's answer as it types out. */
export default function DialogueBox({ playerLine, suspectMsg, displayedText, isTyping, loading, onSkip, onCancel }: {
  playerLine: string
  suspectMsg: Message | null
  displayedText: string
  isTyping: boolean
  /** Waiting for the reply */
  loading: boolean
  onSkip: () => void
  /** Take back the question while the reply is still coming */
  onCancel: () => void
}) {
  const { t, tt } = useLanguage()
  const scrollRef = useRef<HTMLDivElement>(null)

  // Keeps the newest line in view as the reply streams in: long replies scroll
  // instead of being clipped by the box's fixed height.
  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [displayedText, playerLine, loading, suspectMsg])

  return (
    // The whole box is the skip target while the reply types out, not just the text
    <Panel className={`iv__dialogue${isTyping ? ' is-typing' : ''}`} onClick={isTyping ? onSkip : undefined}>
      <div className="iv__dialogue-scroll" ref={scrollRef}>
        {playerLine && <p className="iv__player-line">{t('interro.detective')}：「{playerLine}」</p>}
        {!suspectMsg && !loading && <p className="iv__hint">{t('interro.hint')}</p>}
        {loading && !isTyping && (
          <div className="iv__loading">
            <span className="iv__typing-dots">{t('interro.typing')}</span>
            <button className="iv__cancel" onClick={(e) => { e.stopPropagation(); onCancel() }}>
              <X size={14} /> {tt('取り消す', 'Cancel')}
            </button>
          </div>
        )}
        {suspectMsg && (
          <p className="iv__line">
            「{displayedText}
            {isTyping && <span className="iv__cursor">|</span>}
            」
          </p>
        )}
      </div>
      {isTyping && (
        <button className="iv__skip" onClick={(e) => { e.stopPropagation(); onSkip() }}>
          {t('interro.skip')} ▸
        </button>
      )}
    </Panel>
  )
}
