export type AtmosphereMood = 'desk' | 'case' | 'room' | 'dusty' | 'cold' | 'tense' | 'calm'

/** The mood of a place: machines are cold, shafts and corridors are dusty, everything else is a plain room. */
export function moodForLocation(locationId: string): AtmosphereMood {
  if (/server|monitor|sandbox|lab|digital/i.test(locationId)) return 'cold'
  if (/vent|shaft|corridor|backstage/i.test(locationId)) return 'dusty'
  return 'room'
}

