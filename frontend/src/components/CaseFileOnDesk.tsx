import type { BriefingResult } from '../api/examine'
import { useLanguage } from '../contexts/languageCtx'
import { useScenario } from '../contexts/scenarioCtx'
import { useGame } from '../contexts/gameCtx'
import { suspectIconUrl } from '../utils/portraits'
import CaseFileCard from './CaseFileCard'
import './CaseFileOnDesk.css'

/**
 * The case file as it lies on the desk: the dossier with the victim's photo
 * (or, without one, the first place), and loose papers peeking out from
 * under it. Shown after picking a case and again from the location screen.
 */
export default function CaseFileOnDesk({ briefing }: { briefing: BriefingResult }) {
  const { lang } = useLanguage()
  const { scenario, locations, locationBg } = useScenario()
  const { unlockedLocations } = useGame()

  const firstLocationId = unlockedLocations[0] ?? ''
  const firstLocation = locations(lang).find(l => l.id === firstLocationId)
  const victimPhoto = scenario?.victim ? suspectIconUrl(scenario.victim.id) : undefined

  return (
    <div className="cfd">
      <div className="desk" aria-hidden="true">
        <span className="desk__sheet desk__sheet--a" />
        <span className="desk__sheet desk__sheet--b" />
        <span className="desk__envelope" />
        <span className="desk__note" />
      </div>
      <CaseFileCard
        briefing={briefing}
        photoUrl={victimPhoto ?? (firstLocationId ? locationBg(firstLocationId) : undefined)}
        photoCaption={victimPhoto ? undefined : firstLocation?.name}
      />
    </div>
  )
}
