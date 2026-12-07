import ItemIcon from '../ItemIcon'
import { Panel } from '../ui/Noir'
import type { Discovery } from './useExamine'
import './ClueShowcase.css'

/** The clue Poirot is looking at: picture on top, details below. Tap to put it away. */
export default function ClueShowcase({ clue, onClose }: { clue: Discovery; onClose: () => void }) {
  return (
    <div className="clue-showcase" onClick={onClose}>
      <Panel className="clue-showcase__panel">
        <div className="clue-showcase__img">
          <ItemIcon itemId={clue.itemId} emoji={clue.emoji} />
        </div>
        <h3 className="clue-showcase__name">{clue.name}</h3>
        {clue.text && <p className="clue-showcase__text">{clue.text}</p>}
      </Panel>
    </div>
  )
}
