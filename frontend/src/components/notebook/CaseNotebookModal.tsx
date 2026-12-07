import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { NotebookPen, X } from 'lucide-react'
import { useLanguage } from '../../contexts/languageCtx'
import { useCaseNotes } from '../../contexts/caseNotesCtx'
import { SectionTitle } from '../ui/Noir'
import RelationshipBoard from './RelationshipBoard'
import TimelineBoard from './TimelineBoard'
import { renderMiniMarkdown } from '../../utils/miniMarkdown'
import { playCue } from '../../utils/sound'
import HistoryList from './HistoryList'
import EvidenceTab from './EvidenceTab'
import './CaseNotebookModal.css'
import './NotebookOpening.css'
import './NotebookPageTurn.css'

type Tab = 'history' | 'evidence' | 'relationships' | 'timeline' | 'memo'

/** メモ: written in Markdown on the left page, shown rendered on the right. */
function MemoTab() {
  const { tt } = useLanguage()
  const { memo, setMemo } = useCaseNotes()

  return (
    <>
      <div className="nb-leaf nb-leaf--left">
        <textarea
          className="memo-textarea"
          value={memo}
          onChange={(e) => setMemo(e.target.value)}
          placeholder={tt('犯人は誰か、何が分かったか、自由に書き留めてください...', "Jot down who you suspect and what you've learned...")}
        />
        <p className="memo-hint">
          {tt('# 見出し／**太字**／- 箇条書き が使えます', 'Markdown: # heading, **bold**, - list')}
        </p>
      </div>
      <div className="nb-leaf nb-leaf--right">
        <div className="memo-preview">{renderMiniMarkdown(memo)}</div>
      </div>
    </>
  )
}

/** The page is cut into this many strips; each hangs off the one before it and
 *  turns a little behind it, so the page bends as it goes over (like the title notebook). */
const STRIPS = 10

function TurnStrip({ i }: { i: number }) {
  return (
    <div className={`nbt-strip${i === 0 ? ' nbt-strip--root' : ''}`} style={{ '--i': i } as CSSProperties}>
      <b className="nbt-face nbt-face--front"><i /></b>
      <b className="nbt-face nbt-face--back"><i /></b>
      {i < STRIPS - 1 && <TurnStrip i={i + 1} />}
    </div>
  )
}

/** A blank page turning over the spine: forward (right to left) or back. Its
 *  faces show exactly the paper of the page it leaves and the one it lands on. */
function TurningPage({ dir, onLanded }: { dir: 'next' | 'prev'; onLanded: () => void }) {
  return (
    <div
      className={`nbt nbt--${dir}`}
      // the first strip carries the whole turn; once it has landed the page is taken away
      style={{ '--strips': STRIPS } as CSSProperties}
      onAnimationEnd={(e) => { if ((e.target as HTMLElement).classList.contains('nbt-strip--root')) onLanded() }}
      aria-hidden
    >
      <TurnStrip i={0} />
    </div>
  )
}

export default function CaseNotebookModal({ onClose }: { onClose: () => void }) {
  const { lang, tt } = useLanguage()
  const [tab, setTab] = useState<Tab>('history')
  // Each tab change turns a page: forward (right to left) to a later tab, back to an earlier one
  const [turn, setTurn] = useState<'next' | 'prev' | null>(null)
  // The new tab's writing waits for a turning page only when the tab was changed (not on opening)
  const [turned, setTurned] = useState(false)

  // The back of the opening cover carries the left page: put that page exactly
  // where the real left page is, so the cover lands as leather + page.
  const spreadRef = useRef<HTMLDivElement | null>(null)
  const coverPageRef = useRef<HTMLElement | null>(null)
  useLayoutEffect(() => {
    const spread = spreadRef.current
    const page = coverPageRef.current
    if (!spread || !page) return
    page.style.top = `${spread.offsetTop}px`
    page.style.height = `${spread.offsetHeight}px`
  }, [])

  const tabs: { key: Tab; label: string }[] = [
    { key: 'history', label: tt('記録', 'Log') },
    { key: 'evidence', label: tt('証拠', 'Evidence') },
    { key: 'relationships', label: tt('人物相関図', 'Relationships') },
    { key: 'timeline', label: tt('タイムライン', 'Timeline') },
    { key: 'memo', label: tt('メモ', 'Memo') },
  ]

  // Rendered via a portal straight into document.body: this modal gets
  // triggered from inside headers that use backdrop-filter, and
  // backdrop-filter creates a new containing block for position:fixed
  // descendants — without the portal, the overlay would center itself inside
  // that small header instead of the viewport.
  return createPortal(
    <div className="nr-scrim nb-overlay" onClick={onClose}>
      <div className="nb-book" onClick={(e) => e.stopPropagation()}>
      <div className="nb-panel">
        <div className="nb-header">
          <SectionTitle
            icon={<NotebookPen size={22} />}
            ja={tt('捜査ノート', 'Case Notebook')}
            en={lang === 'ja' ? 'Case Notebook' : undefined}
            divider={false}
          />
          <button className="nr-close" onClick={onClose} aria-label={tt('閉じる', 'Close')}>
            <X size={18} />
          </button>
        </div>
        <div className="nb-tabs" role="tablist">
          {tabs.map(({ key, label }, i) => (
            <button
              key={key}
              role="tab"
              aria-selected={tab === key}
              className={`nb-tab${tab === key ? ' is-active' : ''}`}
              onClick={() => {
                if (key === tab) return
                const from = tabs.findIndex(t => t.key === tab)
                setTurn(i > from ? 'next' : 'prev')
                setTurned(true)
                playCue('notebookPage')
                setTab(key)
              }}
            >
              {label}
            </button>
          ))}
        </div>
        {/* Remounted per tab so each tab's writing fades in under the turning page */}
        <div className={`nb-spread${turned ? ' is-turned' : ''}`} key={tab} ref={spreadRef}>
          {turn && <TurningPage dir={turn} onLanded={() => setTurn(null)} />}
          {tab === 'history' && <HistoryList />}
          {tab === 'evidence' && <EvidenceTab />}
          {tab === 'relationships' && <div className="nb-leaf nb-leaf--span"><RelationshipBoard /></div>}
          {tab === 'timeline' && <div className="nb-leaf nb-leaf--span"><TimelineBoard /></div>}
          {tab === 'memo' && <MemoTab />}
        </div>
      </div>
      {/* Opening: the closed cover swings over the spine; its back is the
          leather inside, so it lands as the left half of the open book */}
      <div className="nb-cover" aria-hidden>
        <span className="nb-cover__face" />
        <span className="nb-cover__face nb-cover__face--back">
          <i className="nb-cover__page" ref={coverPageRef} />
        </span>
      </div>
      </div>
    </div>,
    document.body,
  )
}
