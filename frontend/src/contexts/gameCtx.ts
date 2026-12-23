import { createContext, useContext } from 'react'
import type { Message } from '../types'
import type { GameStatus } from '../api/examine'
import type { Difficulty } from '../utils/difficulty'

/** Indictments: how many the case allows, how many are used, and whether it is decided. */
export interface Attempts {
  max: number
  used: number
  remaining: number
  status: GameStatus
}

interface GameContextValue {
  unlockedLocations: string[]
  /** Clues the player has been shown (clues fetched ahead of time stay hidden until revealed). */
  foundItems: string[]
  holdItems: (ids: string[]) => void
  /** Marks a clue as shown; returns true if it was being held back. */
  releaseItem: (id: string) => boolean
  locationItemCatalog: Record<string, string[]>
  /** Descriptions of found clues in the current language (translated by the backend). */
  itemDescriptions: Record<string, string>
  refetchState: () => Promise<void>
  difficulty: Difficulty
  setDifficulty: (d: Difficulty) => void
  attempts: Attempts
  /** Takes the counts from an /indict response without waiting for /state. */
  setAttempts: (a: Attempts) => void
  resetGame: () => Promise<void>
  getConversation: (suspectId: string) => Message[]
  setConversation: (suspectId: string, msgs: Message[]) => void
}

export const GameCtx = createContext<GameContextValue | null>(null)

export function useGame(): GameContextValue {
  const ctx = useContext(GameCtx)
  if (!ctx) throw new Error('useGame must be used within GameProvider')
  return ctx
}
