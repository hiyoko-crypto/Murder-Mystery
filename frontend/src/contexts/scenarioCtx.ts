import { createContext, useContext } from 'react'
import type { ApiScenario } from '../api/scenario'
import type { BgCredit } from '../utils/backgroundMatch'
import type { Suspect, Location, Item } from '../types'
import type { Lang } from '../i18n'

export interface ScenarioCtx {
  scenario: ApiScenario | null
  loading: boolean
  refetchScenario: () => Promise<void>
  locationBg: (locationId: string) => string
  locationBgCredit: (locationId: string) => BgCredit | null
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
