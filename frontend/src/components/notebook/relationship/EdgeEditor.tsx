import { useLanguage } from '../../../contexts/languageCtx'
import { EDGE_PRESETS, SWATCHES } from './editorState'
import './Editors.css'

/** The card for choosing (or changing) what a line between two people means: preset, own words, colour. */
export default function EdgeEditor({
  mode, bidirectional, label, color,
  onLabelChange, onColorChange, onToggleBidirectional, onConfirm, onDelete, onClose,
}: {
  mode: 'create' | 'edit'
  bidirectional: boolean
  label: string
  color: string
  onLabelChange: (label: string) => void
  onColorChange: (color: string) => void
  onToggleBidirectional: () => void
  onConfirm: (label: string, color: string) => void
  onDelete: () => void
  onClose: () => void
}) {
  const { tt } = useLanguage()
  return (
    <div className="rel-editor-overlay" onClick={onClose}>
      <div className="rel-editor-card" onClick={(e) => e.stopPropagation()}>
        <p className="rel-editor-title">
          {mode === 'create' ? tt('この関係を選ぶ', 'Choose this relationship') : tt('関係を編集', 'Edit relationship')}
        </p>

        <button className={`rel-bidir-toggle${bidirectional ? ' active' : ''}`} onClick={onToggleBidirectional}>
          {bidirectional
            ? tt('↔ 双方向（クリックで一方向に）', '↔ Two-way (click for one-way)')
            : tt('→ 一方向（クリックで双方向に）', '→ One-way (click for two-way)')}
        </button>

        <div className="rel-preset-grid">
          {EDGE_PRESETS.map((p) => (
            <button
              key={p.en}
              className="rel-preset-btn"
              style={{ borderColor: p.color, color: p.color }}
              onClick={() => onConfirm(tt(p.ja, p.en), p.color)}
            >
              {tt(p.ja, p.en)}
            </button>
          ))}
        </div>

        <p className="rel-editor-divider">{tt('または自由入力', 'or write your own')}</p>

        <input
          className="rel-editor-input"
          value={label}
          onChange={(e) => onLabelChange(e.target.value)}
          placeholder={tt('例：怪しい、内緒で会っていた', 'e.g. suspicious, secretly meeting')}
        />

        <div className="rel-swatch-row">
          {SWATCHES.map((c) => (
            <button
              key={c}
              className={`rel-swatch${color === c ? ' selected' : ''}`}
              style={{ background: c }}
              onClick={() => onColorChange(c)}
              title={c}
            />
          ))}
        </div>

        <div className="rel-editor-actions">
          {mode === 'edit' && (
            <button className="rel-editor-delete" onClick={onDelete}>
              {tt('削除', 'Delete')}
            </button>
          )}
          <button className="rel-editor-cancel" onClick={onClose}>
            {tt('キャンセル', 'Cancel')}
          </button>
          <button className="rel-editor-ok" disabled={!label.trim()} onClick={() => onConfirm(label, color)}>
            OK
          </button>
        </div>
      </div>
    </div>
  )
}
