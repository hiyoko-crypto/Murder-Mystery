import { useLanguage } from '../../../contexts/languageCtx'
import './Editors.css'

/** The small card for adding a person/note, or renaming/removing one. */
export default function NodeEditor({ mode, name, onNameChange, onConfirm, onDelete, onClose }: {
  mode: 'add' | 'edit'
  name: string
  onNameChange: (name: string) => void
  onConfirm: () => void
  onDelete: () => void
  onClose: () => void
}) {
  const { tt } = useLanguage()
  return (
    <div className="rel-editor-overlay" onClick={onClose}>
      <div className="rel-editor-card" onClick={(e) => e.stopPropagation()}>
        <p className="rel-editor-title">
          {mode === 'add' ? tt('人物・要素を書き足す', 'Add a person or note') : tt('名前を書き直す', 'Rename')}
        </p>
        <input
          className="rel-editor-input"
          autoFocus
          value={name}
          onChange={(e) => onNameChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) onConfirm()
            if (e.key === 'Escape') onClose()
          }}
          placeholder={tt('例：謎の訪問者、消えた鍵', 'e.g. mystery visitor, missing key')}
        />
        <div className="rel-editor-actions">
          {mode === 'edit' && (
            <button className="rel-editor-delete" onClick={onDelete}>
              {tt('ボードから外す', 'Remove')}
            </button>
          )}
          <button className="rel-editor-cancel" onClick={onClose}>
            {tt('キャンセル', 'Cancel')}
          </button>
          <button className="rel-editor-ok" disabled={!name.trim()} onClick={onConfirm}>
            OK
          </button>
        </div>
      </div>
    </div>
  )
}
