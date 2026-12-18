import { createContext, useContext } from 'react'
import type { Message } from '../types'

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
