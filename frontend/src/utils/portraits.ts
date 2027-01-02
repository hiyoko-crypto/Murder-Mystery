/**
 * 2D character portraits, bundled from src/assets/portraits/<folder>/.
 * Each folder holds neutral / nervous / resigned expressions plus a square
 * face icon cut from the neutral one. A missing expression falls back to neutral.
 *
 * Scenarios with art of their own use the character's id as the folder. Everyone
 * else (generated cases, scenarios whose art isn't made yet) is given one of the
 * stand-in folders, generic-man-1, generic-woman-1, generic-person-1 …
 */
import { detectGender } from './gender'

export type Expression = 'neutral' | 'nervous' | 'resigned'

export const EXPRESSIONS: Expression[] = ['neutral', 'nervous', 'resigned']

// Only URLs are bundled here; the images themselves load when first shown.
const files = import.meta.glob('../assets/portraits/*/*.webp', { eager: true, import: 'default' }) as Record<string, string>

function lookup(folder: string, name: string): string | undefined {
  return files[`../assets/portraits/${folder}/${name}.webp`]
}

/** The requested expression, or the neutral one if that expression's art is missing. */
export function portraitUrl(folder: string, expression: Expression): string | undefined {
  return lookup(folder, expression) ?? lookup(folder, 'neutral')
}

export function faceIconUrl(folder: string): string | undefined {
  return lookup(folder, 'icon')
}

/**
 * Scenarios (the id inside the scenario JSON) whose characters, clues and voice lines were made
 * by hand. That data is keyed by node id alone, and a generated case may well reuse an id such as
 * n_elena or n_key for someone or something else, so it is only used for the scenarios listed here.
 * Add a scenario once its art is in place.
 */
const SCENARIOS_WITH_ART = new Set(['the_final_act', 'sc_bletchley_001'])

export function hasOwnArt(scenarioId: string): boolean {
  return SCENARIOS_WITH_ART.has(scenarioId)
}

const STAND_INS = {
  male: ['generic-man-1', 'generic-man-2', 'generic-man-3'],
  female: ['generic-woman-1', 'generic-woman-2', 'generic-woman-3'],
  unknown: ['generic-person-1', 'generic-person-2'],
}

/** Character id → portrait folder. Stand-ins are dealt out in turn, so a cast looks as varied as they allow. */
export function castPortraits(scenarioId: string, people: { id: string; description: string }[]): Record<string, string> {
  const own = hasOwnArt(scenarioId)
  const dealt = { male: 0, female: 0, unknown: 0 }
  return Object.fromEntries(people.map(({ id, description }) => {
    if (own && lookup(id, 'neutral')) return [id, id]
    const gender = detectGender(description)
    const pool = STAND_INS[gender]
    return [id, pool[dealt[gender]++ % pool.length]]
  }))
}
