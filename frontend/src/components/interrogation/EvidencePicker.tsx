import { ChevronUp, ChevronDown, FileSearch, X } from 'lucide-react'
import { useLanguage } from '../../contexts/languageCtx'
import type { Item } from '../../types'
import ItemIcon from '../ItemIcon'
import './EvidencePicker.css'

/** 証拠を提示する: the found clues to pick from, and the chosen one as a chip above the input. */
export default function EvidencePicker({ items, open, onToggle, selected, onSelect, onClear, disabled }: {
  items: Item[]
  open: boolean
  onToggle: () => void
  selected: Item | null
  onSelect: (item: Item) => void
  onClear: () => void
  disabled: boolean
}) {
  const { t, tt } = useLanguage()
  return (
    <>
      <div className="iv__evidence">
        <button className={`iv__evidence-btn${open ? ' is-open' : ''}`} onClick={onToggle} disabled={disabled} aria-expanded={open}>
          <FileSearch size={20} />
          <span className="iv__evidence-btn-label">{t('interro.panel')}</span>
          {items.length > 0 && <span className="iv__evidence-btn-count">{items.length}</span>}
          {open ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
        </button>
        {!open && !selected && items.length > 0 && (
          <p className="iv__evidence-tip">{tt('選んだ証拠は、次の質問と一緒に見せます', 'The clue you pick is shown with your next question')}</p>
        )}
        {open && (
          items.length === 0 ? (
            <p className="iv__muted">{t('interro.noevidence')}</p>
          ) : (
            <div className="iv__evidence-grid">
              {items.map((item) => (
                <button
                  key={item.id}
                  className={`iv__evidence-item${selected?.id === item.id ? ' is-selected' : ''}`}
                  onClick={() => onSelect(item)}
                  title={item.name}
                >
                  <span className="iv__evidence-thumb"><ItemIcon itemId={item.id} emoji={item.emoji} /></span>
                  <span className="iv__evidence-name">{item.name}</span>
                </button>
              ))}
            </div>
          )
        )}
      </div>

      {selected && (
        <div className="iv__chip">
          <span><ItemIcon itemId={selected.id} emoji={selected.emoji} className="item-icon--inline" /> {selected.name}</span>
          <button onClick={onClear} title={tt('証拠を外す', 'Remove evidence')}>
            <X size={14} />
          </button>
        </div>
      )}
    </>
  )
}
