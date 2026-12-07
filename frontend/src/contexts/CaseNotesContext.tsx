import { useState, useCallback, useEffect, useMemo, type Dispatch, type SetStateAction, type ReactNode } from 'react'
import { useLanguage } from './languageCtx'
import {
  CaseNotesCtx,
  type CaseNotesContextValue,
  type HistoryEntry,
  type RelationshipNode,
  type RelationshipEdge,
  type TimelineEntry,
} from './caseNotesCtx'
import { useScenario } from './scenarioCtx'
import { loadJson, saveJson } from '../utils/storage'

const STORAGE_KEYS = {
  history: 'holmes_notebook_history',
  nodes: 'holmes_notebook_rel_nodes',
  edges: 'holmes_notebook_rel_edges',
  timeline: 'holmes_notebook_timeline',
  memo: 'holmes_notebook_memo',
  seeded: 'holmes_notebook_seeded',
}

/** useState backed by localStorage. Persistence runs in an effect (not inside
 * the updater) so updaters stay pure, and debounceMs lets high-frequency
 * updates (e.g. every keystroke) collapse into one write after they settle. */
function usePersistedState<T>(key: string, initial: T, debounceMs = 0): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => loadJson(key, initial))

  useEffect(() => {
    if (debounceMs === 0) {
      saveJson(key, value)
      return
    }
    const timer = setTimeout(() => saveJson(key, value), debounceMs)
    return () => clearTimeout(timer)
  }, [key, value, debounceMs])

  return [value, setValue]
}

let idCounter = 0
function nextId(prefix: string): string {
  idCounter += 1
  return `${prefix}_${Date.now()}_${idCounter}`
}

function circlePositions(count: number, cx = 320, cy = 240, r = 200): { x: number; y: number }[] {
  return Array.from({ length: count }, (_, i) => {
    const angle = (2 * Math.PI * i) / count - Math.PI / 2
    return { x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) }
  })
}

export function CaseNotesProvider({ children }: { children: ReactNode }) {
  const { lang } = useLanguage()
  const { scenario, suspects: getSuspects } = useScenario()

  const [history, setHistory] = usePersistedState<HistoryEntry[]>(STORAGE_KEYS.history, [])
  const [relationshipNodes, setRelationshipNodes] = usePersistedState<RelationshipNode[]>(STORAGE_KEYS.nodes, [])
  const [relationshipEdges, setRelationshipEdges] = usePersistedState<RelationshipEdge[]>(STORAGE_KEYS.edges, [])
  // debounced: these change on every keystroke, no need to write localStorage that often
  const [timeline, setTimeline] = usePersistedState<TimelineEntry[]>(STORAGE_KEYS.timeline, [], 400)
  const [memo, setMemo] = usePersistedState<string>(STORAGE_KEYS.memo, '', 400)

  // Which case the default nodes/alibi cards were made for (its scenarioId).
  // false = not yet; true = made by an older version that didn't record the case.
  const [seededFor, setSeededFor] = usePersistedState<string | boolean>(STORAGE_KEYS.seeded, false)

  // Ephemeral UI state (not persisted) — one notebook, shared across every page.
  const [isNotebookOpen, setIsNotebookOpen] = useState(false)
  const openNotebook = useCallback(() => setIsNotebookOpen(true), [])
  const closeNotebook = useCallback(() => setIsNotebookOpen(false), [])

  // Seed default relationship-graph nodes (victim + suspects) and one blank
  // alibi card per suspect for the current case — the first time its data is
  // available, after resetNotebook(), and again whenever the case changes.
  // The last one matters: "Start" on the title screen resets the notebook
  // while the previous case is still loaded, so the notes get seeded from that
  // case first and must be redone once the newly picked case arrives.
  useEffect(() => {
    if (!scenario) return
    const caseId = scenario.scenarioId
    if (seededFor === caseId) return
    const susp = getSuspects(lang)
    if (susp.length === 0) return
    // Seeded by an older version: keep the notes if they belong to this case
    if (seededFor === true && relationshipNodes.some(n => susp.some(s => s.id === n.id))) {
      setSeededFor(caseId)
      return
    }
    setSeededFor(caseId)
    setRelationshipEdges([])

    // Suspects come back already translated from getSuspects(); the victim has to go
    // through the scenario's Japanese display-name table the same way.
    const victimName = scenario.victim
      ? (lang === 'ja' ? scenario.displayNamesJa?.[scenario.victim.name] : undefined) ?? scenario.victim.name
      : ''
    const victimNode: RelationshipNode[] = scenario.victim
      ? [{ id: scenario.victim.id, label: victimName, x: 320, y: 240 }]
      : []
    const suspectPositions = circlePositions(susp.length)
    setRelationshipNodes([
      ...victimNode,
      ...susp.map((s, i) => ({ id: s.id, label: s.name, ...suspectPositions[i] })),
    ])

    setTimeline(susp.map(s => ({
      id: nextId('tl'),
      time: '',
      suspectId: s.id,
      text: lang === 'ja' ? `${s.name} のアリバイ` : `${s.name}'s alibi`,
    })))
  }, [seededFor, scenario, lang, getSuspects, relationshipNodes, setSeededFor, setRelationshipNodes, setRelationshipEdges, setTimeline])

  const appendHistory = useCallback((entry: Omit<HistoryEntry, 'id'>) => {
    setHistory(prev => [...prev, { ...entry, id: nextId('hist') }])
  }, [setHistory])

  const moveRelationshipNode = useCallback((id: string, x: number, y: number) => {
    setRelationshipNodes(prev => prev.map(n => (n.id === id ? { ...n, x, y } : n)))
  }, [setRelationshipNodes])

  const addRelationshipNode = useCallback((label: string, x: number, y: number) => {
    setRelationshipNodes(prev => [...prev, { id: nextId('node'), label, x, y }])
  }, [setRelationshipNodes])

  const updateRelationshipNodeLabel = useCallback((id: string, label: string) => {
    setRelationshipNodes(prev => prev.map(n => (n.id === id ? { ...n, label } : n)))
  }, [setRelationshipNodes])

  const removeRelationshipNode = useCallback((id: string) => {
    setRelationshipNodes(prev => prev.filter(n => n.id !== id))
    setRelationshipEdges(prev => prev.filter(e => e.source !== id && e.target !== id))
  }, [setRelationshipNodes, setRelationshipEdges])

  const addRelationshipEdge = useCallback((source: string, target: string, label: string, color?: string, bidirectional?: boolean, sourceHandle?: string, targetHandle?: string) => {
    setRelationshipEdges(prev => [...prev, { id: nextId('edge'), source, target, label, color, bidirectional, sourceHandle, targetHandle }])
  }, [setRelationshipEdges])

  const updateRelationshipEdge = useCallback((id: string, label: string, color?: string, bidirectional?: boolean) => {
    setRelationshipEdges(prev => prev.map(e => (e.id === id ? { ...e, label, color, bidirectional } : e)))
  }, [setRelationshipEdges])

  const updateRelationshipEdgeOffset = useCallback((id: string, manualOffset: number) => {
    setRelationshipEdges(prev => prev.map(e => (e.id === id ? { ...e, manualOffset } : e)))
  }, [setRelationshipEdges])

  const removeRelationshipEdge = useCallback((id: string) => {
    setRelationshipEdges(prev => prev.filter(e => e.id !== id))
  }, [setRelationshipEdges])

  const addTimelineEntry = useCallback((suspectId?: string) => {
    setTimeline(prev => [...prev, { id: nextId('tl'), time: '', suspectId, text: '' }])
  }, [setTimeline])

  const updateTimelineEntry = useCallback((id: string, patch: Partial<Omit<TimelineEntry, 'id'>>) => {
    setTimeline(prev => prev.map(e => (e.id === id ? { ...e, ...patch } : e)))
  }, [setTimeline])

  const removeTimelineEntry = useCallback((id: string) => {
    setTimeline(prev => prev.filter(e => e.id !== id))
  }, [setTimeline])

  const reorderTimeline = useCallback((fromId: string, toId: string) => {
    setTimeline(prev => {
      const fromIdx = prev.findIndex(e => e.id === fromId)
      const toIdx = prev.findIndex(e => e.id === toId)
      if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return prev
      const next = [...prev]
      const [moved] = next.splice(fromIdx, 1)
      next.splice(toIdx, 0, moved)
      return next
    })
  }, [setTimeline])

  const resetNotebook = useCallback(() => {
    setSeededFor(false)
    setHistory([])
    setRelationshipNodes([])
    setRelationshipEdges([])
    setTimeline([])
    setMemo('')
  }, [setSeededFor, setHistory, setRelationshipNodes, setRelationshipEdges, setTimeline, setMemo])

  // All the CRUD callbacks are useCallback-stable, so the only things that
  // actually vary here are the raw state slices — memoizing on just those
  // keeps this object's identity stable across renders that don't touch
  // CaseNotes state (e.g. a re-render triggered by a sibling context).
  const value = useMemo<CaseNotesContextValue>(() => ({
    history,
    appendHistory,
    relationshipNodes,
    relationshipEdges,
    moveRelationshipNode,
    addRelationshipNode,
    updateRelationshipNodeLabel,
    removeRelationshipNode,
    addRelationshipEdge,
    updateRelationshipEdge,
    updateRelationshipEdgeOffset,
    removeRelationshipEdge,
    timeline,
    addTimelineEntry,
    updateTimelineEntry,
    removeTimelineEntry,
    reorderTimeline,
    memo,
    setMemo,
    resetNotebook,
    isNotebookOpen,
    openNotebook,
    closeNotebook,
  }), [
    history, relationshipNodes, relationshipEdges, timeline, memo, isNotebookOpen,
    appendHistory, moveRelationshipNode, addRelationshipNode, updateRelationshipNodeLabel,
    removeRelationshipNode, addRelationshipEdge, updateRelationshipEdge, updateRelationshipEdgeOffset,
    removeRelationshipEdge, addTimelineEntry, updateTimelineEntry, removeTimelineEntry,
    reorderTimeline, setMemo, resetNotebook, openNotebook, closeNotebook,
  ])

  return <CaseNotesCtx.Provider value={value}>{children}</CaseNotesCtx.Provider>
}
