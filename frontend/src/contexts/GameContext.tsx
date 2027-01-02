import { useState, useCallback, useEffect, useRef, type ReactNode } from 'react'
import { resetSession } from '../api/session'
import { useLanguage } from './languageCtx'
import { GameCtx, type Attempts } from './gameCtx'
import { useCaseNotes } from './caseNotesCtx'
import { resetProgress } from '../utils/gameProgress'
import { attemptsFor, loadDifficulty, saveDifficulty, type Difficulty } from '../utils/difficulty'
import type { Message } from '../types'

interface StateResponse {
  available_locations?: { id: string; item_ids?: string[] }[]
  found_items?: { id: string; description?: string }[]
  max_indict_attempts?: number
  indict_attempts_used?: number
  remaining_attempts?: number
}

export function GameProvider({ children }: { children: ReactNode }) {
  const { lang } = useLanguage()
  const { resetNotebook } = useCaseNotes()
  const [unlockedLocations, setUnlockedLocations] = useState<string[]>([])
  const [foundItems, setFoundItems] = useState<string[]>([])
  const [itemDescriptions, setItemDescriptions] = useState<Record<string, string>>({})
  // /state requests are numbered, so a late answer cannot bring back an older state
  const askedRef = useRef(0)
  const appliedRef = useRef(0)
  const [locationItemCatalog, setLocationItemCatalog] = useState<Record<string, string[]>>({})
  const [conversations, setConversations] = useState<Record<string, Message[]>>({})
  const [difficulty, setDifficultyState] = useState<Difficulty>(loadDifficulty)
  const [attempts, setAttempts] = useState<Attempts>(() => {
    const max = attemptsFor(loadDifficulty())
    return { max, remaining: max }
  })

  const setDifficulty = useCallback((d: Difficulty) => {
    saveDifficulty(d)
    setDifficultyState(d)
  }, [])

  const applyState = useCallback((data: StateResponse, request: number) => {
    if (request < appliedRef.current) return
    appliedRef.current = request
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
      setAttempts({ max, remaining: data.remaining_attempts ?? Math.max(0, max - (data.indict_attempts_used ?? 0)) })
    }
  }, [])

  const refetchState = useCallback(async () => {
    const request = ++askedRef.current
    try {
      const res = await fetch(`/state?lang=${lang}`)
      if (!res.ok) return null
      const data: StateResponse = await res.json()
      applyState(data, request)
      return data.remaining_attempts ?? null
    } catch {
      // network error — keep existing state
      return null
    }
  }, [lang, applyState])

  // Initial load (and reload on language change). State is only set from the
  // promise callbacks, never synchronously inside the effect body.
  useEffect(() => {
    let cancelled = false
    const request = ++askedRef.current
    fetch(`/state?lang=${lang}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: StateResponse | null) => {
        if (data && !cancelled) applyState(data, request)
      })
      .catch(() => {
        // network error — keep existing state
      })
    return () => { cancelled = true }
  }, [lang, applyState])

  const resetGame = useCallback(async () => {
    try { await resetSession(attemptsFor(difficulty)) } catch { /* continue anyway */ }
    setUnlockedLocations([])
    setFoundItems([])
    setItemDescriptions({})
    resetProgress()
    setLocationItemCatalog({})
    setConversations({})
    resetNotebook()
    await refetchState()
  }, [difficulty, refetchState, resetNotebook])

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
      foundItems,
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
