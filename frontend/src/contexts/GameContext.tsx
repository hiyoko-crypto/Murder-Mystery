import { useState, useCallback, useEffect, useMemo, useRef, type ReactNode } from 'react'
import { resetSession } from '../api/session'
import { useLanguage } from './languageCtx'
import { GameCtx, type Attempts } from './gameCtx'
import { useCaseNotes } from './caseNotesCtx'
import { isRevealed, markRevealed, resetProgress } from '../utils/gameProgress'
import { attemptsFor, loadDifficulty, saveDifficulty, type Difficulty } from '../utils/difficulty'
import type { Message } from '../types'
import type { GameStatus } from '../api/examine'

interface StateResponse {
  available_locations?: { id: string; item_ids?: string[] }[]
  found_items?: { id: string; description?: string }[]
  max_indict_attempts?: number
  indict_attempts_used?: number
  remaining_attempts?: number
  game_status?: GameStatus
}

export function GameProvider({ children }: { children: ReactNode }) {
  const { lang } = useLanguage()
  const { resetNotebook } = useCaseNotes()
  const [unlockedLocations, setUnlockedLocations] = useState<string[]>([])
  const [foundItems, setFoundItems] = useState<string[]>([])
  const [itemDescriptions, setItemDescriptions] = useState<Record<string, string>>({})
  const [held, setHeld] = useState<string[]>([])
  const heldRef = useRef<string[]>([])
  const [locationItemCatalog, setLocationItemCatalog] = useState<Record<string, string[]>>({})
  const [conversations, setConversations] = useState<Record<string, Message[]>>({})
  const [difficulty, setDifficultyState] = useState<Difficulty>(loadDifficulty)
  const [attempts, setAttempts] = useState<Attempts>(() => {
    const max = attemptsFor(loadDifficulty())
    return { max, used: 0, remaining: max, status: 'playing' }
  })

  const setDifficulty = useCallback((d: Difficulty) => {
    saveDifficulty(d)
    setDifficultyState(d)
  }, [])

  const applyState = useCallback((data: StateResponse) => {
    const locations = data.available_locations ?? []
    setUnlockedLocations(locations.map((l) => l.id))
    setLocationItemCatalog(
      Object.fromEntries(locations.map((l) => [l.id, l.item_ids ?? []]))
    )
    setFoundItems(
      (data.found_items ?? []).map((i) => i.id)
    )
    setItemDescriptions(
      Object.fromEntries((data.found_items ?? []).map((i) => [i.id, i.description ?? '']))
    )
    // Older backends do not send the counts: keep what we have
    if (data.max_indict_attempts !== undefined) {
      const max = data.max_indict_attempts
      const used = data.indict_attempts_used ?? 0
      setAttempts({ max, used, remaining: data.remaining_attempts ?? Math.max(0, max - used), status: data.game_status ?? 'playing' })
    }
  }, [])

  const refetchState = useCallback(async () => {
    try {
      const res = await fetch(`/state?lang=${lang}`)
      if (!res.ok) return
      applyState(await res.json())
    } catch {
      // network error — keep existing state
    }
  }, [lang, applyState])

  // Initial load (and reload on language change). State is only set from the
  // promise callbacks, never synchronously inside the effect body.
  useEffect(() => {
    let cancelled = false
    fetch(`/state?lang=${lang}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: StateResponse | null) => {
        if (data && !cancelled) applyState(data)
      })
      .catch(() => {
        // network error — keep existing state
      })
    return () => { cancelled = true }
  }, [lang, applyState])

  const setHeldBoth = useCallback((next: string[]) => {
    heldRef.current = next
    setHeld(next)
  }, [])

  const holdItems = useCallback((ids: string[]) => {
    const current = heldRef.current
    const add = ids.filter(id => !isRevealed(id) && !current.includes(id))
    if (add.length > 0) setHeldBoth([...current, ...add])
  }, [setHeldBoth])

  const releaseItem = useCallback((id: string) => {
    const wasHeld = heldRef.current.includes(id)
    markRevealed(id)
    if (wasHeld) setHeldBoth(heldRef.current.filter(x => x !== id))
    return wasHeld
  }, [setHeldBoth])

  const visibleFound = useMemo(() => foundItems.filter(id => !held.includes(id)), [foundItems, held])

  const resetGame = useCallback(async () => {
    try { await resetSession(attemptsFor(difficulty)) } catch { /* continue anyway */ }
    setUnlockedLocations([])
    setFoundItems([])
    setItemDescriptions({})
    resetProgress()
    setHeldBoth([])
    setLocationItemCatalog({})
    setConversations({})
    resetNotebook()
    await refetchState()
  }, [difficulty, refetchState, resetNotebook, setHeldBoth])

  const getConversation = useCallback(
    (suspectId: string): Message[] => conversations[suspectId] ?? [],
    [conversations]
  )

  const setConversation = useCallback(
    (suspectId: string, msgs: Message[]) =>
      setConversations(prev => ({ ...prev, [suspectId]: msgs })),
    []
  )

  return (
    <GameCtx.Provider value={{
      unlockedLocations,
      foundItems: visibleFound,
      holdItems,
      releaseItem,
      locationItemCatalog,
      itemDescriptions,
      refetchState,
      difficulty,
      setDifficulty,
      attempts,
      setAttempts,
      resetGame,
      getConversation,
      setConversation,
    }}>
      {children}
    </GameCtx.Provider>
  )
}
