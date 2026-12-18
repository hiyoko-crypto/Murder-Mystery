import { Handle, Position, type NodeProps } from '@xyflow/react'
import './RelNode.css'

// A small, steady tilt per card (from its id), so the photos look pinned by hand
function tiltFor(id: string): number {
  let h = 0
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) | 0
  return ((Math.abs(h) % 7) - 3) * 1.2
}

// People with a picture are polaroids taped to the page; anything else the
// player adds is a scrap of paper. The victim's photo has a black ribbon.
export default function RelNode({ id, data }: NodeProps) {
  const { label: rawLabel, icon, victim } = (data ?? {}) as { label?: string; icon?: string; victim?: boolean }
  const label = String(rawLabel ?? '')
  return (
    <>
      {/* Default nodes only get one source handle (bottom) and one target handle
          (top), so you could only ever drag a connection "downward." isConnectableStart
          / isConnectableEnd both default to true regardless of a handle's declared
          type, so a single handle per side is already draggable *and* droppable —
          no need to stack a source+target pair at each position (that was tried
          first and made connections flaky: whichever handle rendered on top
          silently ate the other's pointer events). connectionMode="loose" on
          <ReactFlow> additionally lets source-typed and target-typed handles
          connect to each other freely. */}
      <Handle type="source" position={Position.Top} id="top" className="rel-handle rel-handle-top" />
      <Handle type="source" position={Position.Right} id="right" className="rel-handle rel-handle-right" />
      <Handle type="source" position={Position.Bottom} id="bottom" className="rel-handle rel-handle-bottom" />
      <Handle type="source" position={Position.Left} id="left" className="rel-handle rel-handle-left" />
      <div className={icon ? 'rel-card' : 'rel-scrap'} style={{ transform: `rotate(${tiltFor(id)}deg)` }}>
        <span className="nr-tape" aria-hidden />
        {icon && (
          <div className="rel-card__photo">
            <img src={icon} alt="" />
            {victim && <span className="rel-card__ribbon" aria-hidden />}
          </div>
        )}
        <span className="rel-card__name">{label}</span>
      </div>
    </>
  )
}
