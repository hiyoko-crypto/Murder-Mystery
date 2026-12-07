import { X } from 'lucide-react'
import { useLanguage } from '../../contexts/languageCtx'
import { useScenario } from '../../contexts/scenarioCtx'
import { useSceneTransition } from '../../contexts/sceneTransitionContext'
import MapView from '../MapView'
import { SectionTitle } from '../ui/Noir'
import './MapOverlay.css'

/** 「移動」: the map over the scene; picking a place walks there. */
export default function MapOverlay({ currentId, unlocked, newIds, onClose }: {
  currentId: string
  unlocked: string[]
  /** Places that became reachable since the map was last opened (NEW badge) */
  newIds: string[]
  onClose: () => void
}) {
  const { lang, tt } = useLanguage()
  const { scenario, locations, locationBg } = useScenario()
  const { go } = useSceneTransition()

  return (
    <div className="nr-scrim loc-map-scrim" onClick={onClose}>
      <div className="loc-map" onClick={e => e.stopPropagation()}>
        <div className="loc-map__head">
          <SectionTitle ja={tt('どこへ向かう？', 'Where to?')} en={lang === 'ja' ? 'Map' : undefined} />
          <button className="nr-close" onClick={onClose} aria-label={tt('閉じる', 'Close')}>
            <X size={16} />
          </button>
        </div>
        <MapView
          scenarioId={scenario?.scenarioId ?? ''}
          locations={locations(lang)}
          unlocked={unlocked}
          currentId={currentId}
          locationBg={locationBg}
          newIds={newIds}
          onGo={(locId) => go(`/location/${locId}`)}
        />
      </div>
    </div>
  )
}
