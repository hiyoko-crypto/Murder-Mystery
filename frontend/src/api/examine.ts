import { loadJson, saveJson } from '../utils/storage'
import { scenarioFileId } from '../utils/scenarioFile'
import bakedBriefings from '../data/briefingCache.json'

const BASE = import.meta.env.VITE_API_URL ?? ''

export interface ExaminedItem {
  id: string
  name: string
  description: string
}

export interface ExamineLocationResult {
  description: string
  newly_found: ExaminedItem[]
  already_found: ExaminedItem[]
  unlocked_location: string | null
}

export interface ExamineItemResult {
  name: string
  description: string
  significance: string
  unlocked_location: string | null
}

export interface BriefingResult {
  title: string
  setting: string
  victim: string
  time_of_murder: string
  time_discovered: string
  weapon: string
  scene: string
  suspects: { id: string; name: string }[]
}

/** "playing" = still has indictments left; "won" / "lost" = the case is decided. */
export type GameStatus = 'playing' | 'won' | 'lost'

export interface FeedbackPoint {
  type?: string
  group_id?: string
  detail: string
  /** Missing evidence: "required" = decisive, "supporting" = would have helped */
  importance?: 'required' | 'supporting'
  /** Only once the case is decided: the facts that were lacking, and the clues never found */
  missing_facts?: string[]
  undiscovered_items?: string[]
}

/** Why an indictment was turned down. No scores: only what was wrong and what was missing. */
export interface IndictFeedback {
  /** Contains 'extraction_error' when the reasoning could not be read (that attempt is not used up) */
  failure_reasons: string[]
  summary: string
  passed_points: FeedbackPoint[]
  wrong_points: FeedbackPoint[]
  missing_points: FeedbackPoint[]
  /** Only once the case is decided (won / lost) */
  solution_explanation?: string
}

export interface IndictResult {
  correct: boolean
  accused_name: string
  reason_accepted: boolean
  won: boolean
  message: string
  game_status: GameStatus
  attempts_used: number
  max_attempts: number
  remaining_attempts: number
  feedback?: IndictFeedback | null
}

/** The case is already decided (HTTP 409): an indictment after the last one. */
export class CaseClosedError extends Error {}

/** What is in a place. Nothing counts as found until findItem is called for it. */
export async function previewLocation(locationId: string, lang = 'ja'): Promise<ExamineLocationResult> {
  const res = await fetch(`${BASE}/examine/location/${locationId}?lang=${lang}&preview=true`, { method: 'POST' })
  if (!res.ok) throw new Error(`examine location ${res.status}`)
  return res.json()
}

/** The player has now been shown this clue: it counts as found. */
export async function findItem(locationId: string, itemId: string, lang = 'ja'): Promise<void> {
  const res = await fetch(`${BASE}/examine/location/${locationId}/found/${itemId}?lang=${lang}`, { method: 'POST' })
  if (!res.ok) throw new Error(`find item ${res.status}`)
}

export async function examineItem(itemId: string, lang = 'ja'): Promise<ExamineItemResult> {
  const res = await fetch(`${BASE}/examine/item/${itemId}?lang=${lang}`)
  if (!res.ok) throw new Error(`examine item ${res.status}`)
  return res.json()
}

// The briefing is static per-scenario case info (no gameplay state attached),
// so it only ever needs to be translated once, period — not once per player.
// `data/briefingCache.json` is baked ahead of time (fetched once from a
// running backend and committed) for every shipped scenario, so players
// never pay the cold-cache LLM-translation wait at all. The localStorage
// cache below is just a dev-time fallback for a scenario that hasn't been
// baked into that file yet (e.g. one just added, before its entry is
// generated) — see README's scenario section for how to regenerate it.
function briefingCacheKey(scenarioId: string, lang: string): string {
  return `holmes_briefing_${scenarioId}_${lang}`
}

/** Briefing shipped in briefingCache.json, if this scenario has been baked. */
export function bakedBriefing(scenarioId: string, lang: string): BriefingResult | undefined {
  return (bakedBriefings as Record<string, Record<string, BriefingResult>>)[scenarioFileId(scenarioId)]?.[lang]
}

/** The briefing if it is at hand without asking the backend: baked, or kept from an earlier time it was opened. */
export function knownBriefing(scenarioId: string, lang: string): BriefingResult | undefined {
  return bakedBriefing(scenarioId, lang)
    ?? (scenarioId ? loadJson<BriefingResult | null>(briefingCacheKey(scenarioId, lang), null) ?? undefined : undefined)
}

export async function fetchBriefing(scenarioId: string, lang = 'ja'): Promise<BriefingResult> {
  const known = knownBriefing(scenarioId, lang)
  if (known) return known

  // Generous timeout: right after switching scenarios the backend's Japanese
  // translation cache is cold, and every briefing field is its own LLM call
  // on a cache miss — that can comfortably exceed 15s.
  const res = await fetch(`${BASE}/briefing?lang=${lang}`, { signal: AbortSignal.timeout(60000) })
  if (!res.ok) throw new Error(`briefing ${res.status}`)
  const data: BriefingResult = await res.json()
  if (scenarioId) saveJson(briefingCacheKey(scenarioId, lang), data)
  return data
}

export async function callIndict(suspectId: string, reason: string, lang = 'ja'): Promise<IndictResult> {
  const res = await fetch(`${BASE}/indict`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ suspect_id: suspectId, reason, lang }),
  })
  if (res.status === 409) throw new CaseClosedError('case already decided')
  if (!res.ok) throw new Error(`indict ${res.status}`)
  return res.json()
}
