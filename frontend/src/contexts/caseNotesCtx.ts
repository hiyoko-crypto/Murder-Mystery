import { createContext, useContext } from 'react'

export type HistoryEventType = 'chat' | 'unlock_location' | 'examine_location' | 'indict'

export interface HistoryEntry {
  id: string
  type: HistoryEventType
  suspectId?: string
  locationId?: string
  itemIds?: string[]
  summary: string
}

export interface RelationshipNode {
  id: string
  label: string
  x: number
  y: number
}

export interface RelationshipEdge {
  id: string
  source: string
  target: string
  label: string
  color?: string
  bidirectional?: boolean
  /** Which of the node's 4 side handles this edge is anchored to — without
   * these, multiple edges on a node with several handles resolve to an
   * ambiguous/default handle, which can make an existing edge's rendered
   * path jump or vanish once another edge is added. */
  sourceHandle?: string
  targetHandle?: string
  /** User-dragged bow amount (perpendicular px from the straight chord),
   * overriding the automatic multi-edge fan-out offset once set. */
  manualOffset?: number
}

export interface TimelineEntry {
  id: string
  time: string
  suspectId?: string
  text: string
}

export interface CaseNotesContextValue {
  history: HistoryEntry[]
  appendHistory: (entry: Omit<HistoryEntry, 'id'>) => void

  relationshipNodes: RelationshipNode[]
  relationshipEdges: RelationshipEdge[]
  moveRelationshipNode: (id: string, x: number, y: number) => void
  addRelationshipNode: (label: string, x: number, y: number) => void
  updateRelationshipNodeLabel: (id: string, label: string) => void
  removeRelationshipNode: (id: string) => void
  addRelationshipEdge: (source: string, target: string, label: string, color?: string, bidirectional?: boolean, sourceHandle?: string, targetHandle?: string) => void
  updateRelationshipEdge: (id: string, label: string, color?: string, bidirectional?: boolean) => void
  updateRelationshipEdgeOffset: (id: string, manualOffset: number) => void
  removeRelationshipEdge: (id: string) => void

  timeline: TimelineEntry[]
  addTimelineEntry: (suspectId?: string) => void
  updateTimelineEntry: (id: string, patch: Partial<Omit<TimelineEntry, 'id'>>) => void
  removeTimelineEntry: (id: string) => void
  reorderTimeline: (fromId: string, toId: string) => void

  memo: string
  setMemo: (text: string) => void

  resetNotebook: () => void

  isNotebookOpen: boolean
  openNotebook: () => void
  closeNotebook: () => void
}

export const CaseNotesCtx = createContext<CaseNotesContextValue | null>(null)

export function useCaseNotes(): CaseNotesContextValue {
  const ctx = useContext(CaseNotesCtx)
  if (!ctx) throw new Error('useCaseNotes must be used within CaseNotesProvider')
  return ctx
}
