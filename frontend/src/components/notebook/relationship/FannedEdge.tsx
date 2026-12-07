import { useState } from 'react'
import { BaseEdge, EdgeLabelRenderer, useStore, type EdgeProps } from '@xyflow/react'
import './FannedEdge.css'

// Custom edge that bows perpendicular to the source→target line by a fixed
// pixel amount, instead of relying on the built-in bezier `curvature` (which
// only offsets along the connection axis — it does nothing when two nodes
// happen to line up vertically or horizontally, so parallel edges between
// the same pair still landed exactly on top of each other).
export default function FannedEdge({ id, sourceX, sourceY, targetX, targetY, label, style, markerEnd, markerStart, data }: EdgeProps) {
  const edgeData = data as { color: string; offset: number; onBendChange: (id: string, offset: number) => void; onLabelClick: (id: string) => void }
  const zoom = useStore((s) => s.transform[2])
  const [dragOffset, setDragOffset] = useState<number | null>(null)
  const offset = dragOffset ?? edgeData.offset
  const dx = targetX - sourceX
  const dy = targetY - sourceY
  const len = Math.sqrt(dx * dx + dy * dy) || 1
  const perpX = -dy / len
  const perpY = dx / len
  // Shift the endpoints themselves too (not just the midpoint) — otherwise
  // every parallel edge still converges to the exact same point right where
  // it meets the node, and the arrowheads end up bunched together there
  // even though the middle of the lines fan out fine.
  const endOffset = offset * 0.45
  const sx = sourceX + perpX * endOffset
  const sy = sourceY + perpY * endOffset
  const tx = targetX + perpX * endOffset
  const ty = targetY + perpY * endOffset
  const midX = (sx + tx) / 2 + perpX * offset
  const midY = (sy + ty) / 2 + perpY * offset

  // Stop the drawn line a few px short of each node's handle dot. The dots
  // live in the nodes pane, which paints above the edges pane, so a line
  // (and its arrowhead) that runs all the way to the exact handle center
  // renders completely underneath — and therefore invisible behind — the
  // opaque dot. Pulling back along the curve's own tangent leaves the
  // arrowhead sitting just before the dot instead of hidden beneath it.
  // Matches the handle dot's own size (.rel-handle in RelationshipBoard.css)
  // — resizing one without the other reopens the same invisible-arrow bug.
  const GAP = 9
  const pullBack = (fromX: number, fromY: number, towardX: number, towardY: number) => {
    const ddx = towardX - fromX
    const ddy = towardY - fromY
    const dlen = Math.sqrt(ddx * ddx + ddy * ddy) || 1
    return [towardX - (ddx / dlen) * GAP, towardY - (ddy / dlen) * GAP] as const
  }
  const [drawTx, drawTy] = pullBack(midX, midY, tx, ty)
  const [drawSx, drawSy] = markerStart ? pullBack(midX, midY, sx, sy) : [sx, sy]

  const path = `M ${drawSx},${drawSy} Q ${midX},${midY} ${drawTx},${drawTy}`
  // The label sits on the curve itself, not at the bezier control point —
  // for a quadratic curve the midpoint (t=0.5) is halfway between the
  // control point and the chord's midpoint, not the control point itself.
  // Using the control point directly (as before) put the label noticeably
  // further from the line than the line actually bows.
  const labelX = 0.25 * sx + 0.5 * midX + 0.25 * tx
  const labelY = 0.25 * sy + 0.5 * midY + 0.25 * ty

  // The label doubles as the "bend" handle: drag it to bow the curve, or
  // just click it (no real movement) to open the edit popup. Mouse deltas
  // are in screen px, so they're divided by the canvas zoom level to get
  // the equivalent flow-space distance, then projected onto the curve's
  // perpendicular so dragging left/right of the line actually bows it.
  const handlePointerDown = (e: React.PointerEvent) => {
    e.stopPropagation()
    const startX = e.clientX
    const startY = e.clientY
    const startOffset = offset
    let moved = false
    let latestOffset = startOffset

    const onMove = (ev: PointerEvent) => {
      const dxScreen = ev.clientX - startX
      const dyScreen = ev.clientY - startY
      if (Math.abs(dxScreen) > 3 || Math.abs(dyScreen) > 3) moved = true
      const dxFlow = dxScreen / zoom
      const dyFlow = dyScreen / zoom
      const proj = dxFlow * perpX + dyFlow * perpY
      // *2: the control point moves 2x as far as the curve's own midpoint
      // does, so this keeps the curve tracking the cursor 1:1 while dragging.
      latestOffset = startOffset + proj * 2
      setDragOffset(latestOffset)
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      setDragOffset(null)
      if (moved) edgeData.onBendChange(id, latestOffset)
      else edgeData.onLabelClick(id)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  return (
    <>
      <BaseEdge path={path} style={style} markerEnd={markerEnd} markerStart={markerStart} />
      <EdgeLabelRenderer>
        <div
          className="rel-edge-label"
          style={{
            position: 'absolute',
            transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
            color: edgeData.color,
          }}
          onPointerDown={handlePointerDown}
        >
          {label}
        </div>
      </EdgeLabelRenderer>
    </>
  )
}
