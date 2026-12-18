// Common relationship types, ready to pick with one click instead of typing
// a label from scratch every time — each carries its own color so edges
// stay visually distinguishable at a glance.
export const EDGE_PRESETS = [
  { ja: '動機',   en: 'Motive',    color: '#a8342f' },
  { ja: 'アリバイ', en: 'Alibi',     color: '#35608c' },
  { ja: '疑惑',   en: 'Suspicion', color: '#9c6b1f' },
  { ja: '友人',   en: 'Friend',    color: '#2f7a3d' },
  { ja: '敵対',   en: 'Hostile',   color: '#7a2420' },
  { ja: '恋愛',   en: 'Romantic',  color: '#b0568a' },
  { ja: '家族',   en: 'Family',    color: '#4a7a6e' },
]

export const SWATCHES = ['#a8342f', '#35608c', '#9c6b1f', '#2f7a3d', '#7a2420', '#b0568a', '#4a7a6e', '#3a3020']

/** The small card for adding a person/note, or renaming/removing one. */
export type NodeEditorState =
  | { mode: 'add'; x: number; y: number }
  | { mode: 'edit'; id: string }

export interface EdgeEditorState {
  mode: 'create' | 'edit'
  edgeId?: string
  source?: string
  target?: string
  sourceHandle?: string
  targetHandle?: string
  bidirectional: boolean
}
