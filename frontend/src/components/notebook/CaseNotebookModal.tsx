import { useState } from 'react'
import { createPortal } from 'react-dom'
import { NotebookPen, X } from 'lucide-react'
import { useLanguage } from '../../contexts/languageCtx'
import { useCaseNotes } from '../../contexts/caseNotesCtx'
import { SectionTitle } from '../ui/Noir'
import RelationshipBoard from './RelationshipBoard'
import TimelineBoard from './TimelineBoard'
import { renderMiniMarkdown } from '../../utils/miniMarkdown'
import HistoryList from './HistoryList'
import EvidenceTab from './EvidenceTab'
import './CaseNotebookModal.css'

type Tab = 'history' | 'evidence' | 'relationships' | 'timeline' | 'memo'

/** メモ: written in Markdown on the left page, shown rendered on the right. */
function MemoTab() {
  const { lang } = useLanguage()
  const ja = lang === 'ja'
  const { memo, setMemo } = useCaseNotes()

  return (
    <>
      <div className="nb-leaf nb-leaf--left">
        <textarea
          className="memo-textarea"
          value={memo}
          onChange={(e) => setMemo(e.target.value)}
          placeholder={ja ? '犯人は誰か、何が分かったか、自由に書き留めてください...' : "Jot down who you suspect and what you've learned..."}
        />
        <p className="memo-hint">
          {ja ? '# 見出し／**太字**／- 箇条書き が使えます' : 'Markdown: # heading, **bold**, - list'}
        </p>
      </div>
      <div className="nb-leaf nb-leaf--right">
        <div className="memo-preview">{renderMiniMarkdown(memo)}</div>
      </div>
    </>
  )
}

export default function CaseNotebookModal({ onClose }: { onClose: () => void }) {
  const { lang } = useLanguage()
  const [tab, setTab] = useState<Tab>('history')
  // Each tab change turns a page: forward (right to left) to a later tab, back to an earlier one
  const [turn, setTurn] = useState<{ n: number; dir: 'next' | 'prev' } | null>(null)
  const ja = lang === 'ja'

  const tabs: { key: Tab; label: string }[] = [
    { key: 'history', label: ja ? '記録' : 'Log' },
    { key: 'evidence', label: ja ? '証拠' : 'Evidence' },
    { key: 'relationships', label: ja ? '人物相関図' : 'Relationships' },
    { key: 'timeline', label: ja ? 'タイムライン' : 'Timeline' },
    { key: 'memo', label: ja ? 'メモ' : 'Memo' },
  ]

  // Rendered via a portal straight into document.body: this modal gets
  // triggered from inside headers that use backdrop-filter, and
  // backdrop-filter creates a new containing block for position:fixed
  // descendants — without the portal, the overlay would center itself inside
  // that small header instead of the viewport.
  return createPortal(
    <div className="nr-scrim nb-overlay" onClick={onClose}>
      <div className="nb-panel" onClick={(e) => e.stopPropagation()}>
        <div className="nb-header">
          <SectionTitle
            icon={<NotebookPen size={22} />}
            ja={ja ? '捜査ノート' : 'Case Notebook'}
            en={ja ? 'Case Notebook' : undefined}
            divider={false}
          />
          <button className="nr-close" onClick={onClose} aria-label={ja ? '閉じる' : 'Close'}>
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
                setTurn(prev => ({ n: (prev?.n ?? 0) + 1, dir: i > from ? 'next' : 'prev' }))
                setTab(key)
              }}
            >
              {label}
            </button>
          ))}
        </div>
        {/* Remounted per tab so each tab's writing fades in under the turning page */}
        <div className="nb-spread" key={tab}>
          {turn && (
            <div key={turn.n} className={`nb-turn nb-turn--${turn.dir}`} aria-hidden>
              <span className="nb-turn__face" />
              <span className="nb-turn__face nb-turn__face--back" />
            </div>
          )}
          {tab === 'history' && <HistoryList />}
          {tab === 'evidence' && <EvidenceTab />}
          {tab === 'relationships' && <div className="nb-leaf nb-leaf--span"><RelationshipBoard /></div>}
          {tab === 'timeline' && <div className="nb-leaf nb-leaf--span"><TimelineBoard /></div>}
          {tab === 'memo' && <MemoTab />}
        </div>
        {/* The cover swings open over the spine when the notebook is opened */}
        <div className="nb-cover" aria-hidden />
      </div>
    </div>,
    document.body,
  )
}
