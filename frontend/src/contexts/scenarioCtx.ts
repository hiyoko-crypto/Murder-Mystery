import { createContext, useContext } from 'react'
import type { ApiScenario } from '../api/scenario'
import type { BgCredit } from '../utils/backgroundMatch'
import type { Suspect, Location, Item } from '../types'
import type { Lang } from '../i18n'
import type { Expression } from '../utils/portraits'

export interface ScenarioCtx {
  scenario: ApiScenario | null
  loading: boolean
  refetchScenario: () => Promise<void>
  locationBg: (locationId: string) => string
  locationBgCredit: (locationId: string) => BgCredit | null
  /** A character's picture: their own, or a stand-in. undefined for anyone not in the scenario's cast */
  portrait: (characterId: string, expression: Expression) => string | undefined
  faceIcon: (characterId: string) => string | undefined
  /** Whether this scenario has hand-made art and voice lines (keyed by node id) */
  ownArt: boolean
  suspects: (lang: Lang) => Suspect[]
  locations: (lang: Lang) => Location[]
  items: (lang: Lang) => Item[]
  /** The victim's name as shown in `lang` ('' with no victim) */
  victimName: (lang: Lang) => string
}

export const ScenarioContext = createContext<ScenarioCtx | null>(null)

export function useScenario(): ScenarioCtx {
  const ctx = useContext(ScenarioContext)
  if (!ctx) throw new Error('useScenario must be inside ScenarioProvider')
  return ctx
}
