import { loadJson, saveJson } from './storage'

/** How many times the player may file an indictment: easy 3, normal 2, hard 1. */
export type Difficulty = 'easy' | 'normal' | 'hard'

export const DIFFICULTIES: { id: Difficulty; attempts: number; ja: string; en: string }[] = [
  { id: 'easy', attempts: 3, ja: 'イージー', en: 'Easy' },
  { id: 'normal', attempts: 2, ja: 'ノーマル', en: 'Normal' },
  { id: 'hard', attempts: 1, ja: 'ハード', en: 'Hard' },
]

export const DEFAULT_DIFFICULTY: Difficulty = 'easy'

const KEY = 'holmes_difficulty'

export function attemptsFor(difficulty: Difficulty): number {
  return (DIFFICULTIES.find(d => d.id === difficulty) ?? DIFFICULTIES[0]).attempts
}

export function loadDifficulty(): Difficulty {
  const saved = loadJson<string>(KEY, DEFAULT_DIFFICULTY)
  return DIFFICULTIES.some(d => d.id === saved) ? (saved as Difficulty) : DEFAULT_DIFFICULTY
}

export function saveDifficulty(difficulty: Difficulty) {
  saveJson(KEY, difficulty)
}
