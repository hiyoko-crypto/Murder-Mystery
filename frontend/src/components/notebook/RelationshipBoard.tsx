import { useCallback, useMemo, useRef, useState } from 'react'
import {
  ReactFlow,
  Controls,
  ConnectionMode,
  MarkerType,
  applyNodeChanges,
  type Node,
  type Edge,
  type NodeChange,
  type EdgeChange,
  type Connection,
  type ReactFlowInstance,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { useCaseNotes, type RelationshipNode } from '../../contexts/caseNotesCtx'
import { useScenario } from '../../contexts/scenarioCtx'
import { useLanguage } from '../../contexts/languageCtx'
import FannedEdge from './relationship/FannedEdge'
import RelNode from './relationship/RelNode'
import NodeEditor from './relationship/NodeEditor'
import EdgeEditor from './relationship/EdgeEditor'
import { SWATCHES, type NodeEditorState, type EdgeEditorState } from './relationship/editorState'
import './RelationshipBoard.css'

const edgeTypes = { fanned: FannedEdge }

const nodeTypes = { relNode: RelNode }

function toFlowNodes(nodes: RelationshipNode[], victimId: string | undefined, faceIcon: (id: string) => string | undefined): Node[] {
  return nodes.map(n => ({
    id: n.id,
    type: 'relNode',
    position: { x: n.x, y: n.y },
    data: { label: n.label, icon: faceIcon(n.id), victim: n.id === victimId },
    className: n.id === victimId ? 'rel-node rel-node-victim' : 'rel-node',
  }))
}

export default function RelationshipBoard() {
  const { lang, tt } = useLanguage()
  const { scenario, victimName, faceIcon } = useScenario()
  const victimId = scenario?.victim?.id
  const {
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
  } = useCaseNotes()

  const instanceRef = useRef<ReactFlowInstance | null>(null)
  // A saved victim label may still be the scenario's raw English name; show the Japanese one.
  const victimRawName = scenario?.victim?.name
  const victimShownName = victimName(lang)
  const shownNodes = useMemo(
    () => relationshipNodes.map(n =>
      n.id === victimId && n.label === victimRawName && victimShownName !== victimRawName ? { ...n, label: victimShownName } : n),
    [relationshipNodes, victimId, victimRawName, victimShownName],
  )
  const [nodes, setNodes] = useState<Node[]>(() => toFlowNodes(shownNodes, victimId, faceIcon))
  const [editor, setEditor] = useState<EdgeEditorState | null>(null)
  const [nodeEditor, setNodeEditor] = useState<NodeEditorState | null>(null)
  const [nodeName, setNodeName] = useState('')
  const [customLabel, setCustomLabel] = useState('')
  const [customColor, setCustomColor] = useState(SWATCHES[0])

  // Re-derive the flow nodes whenever the stored nodes change. Done while
  // rendering (not in an effect) so React re-renders once with the new state.
  const [syncedFrom, setSyncedFrom] = useState({ shownNodes, victimId, faceIcon })
  if (syncedFrom.shownNodes !== shownNodes || syncedFrom.victimId !== victimId || syncedFrom.faceIcon !== faceIcon) {
    setSyncedFrom({ shownNodes, victimId, faceIcon })
    setNodes(toFlowNodes(shownNodes, victimId, faceIcon))
  }

  // The edge's label doubles as its drag handle (see FannedEdge) — a plain
  // click with no real movement lands here to open the same editor a click
  // on the line itself opens.
  const handleEdgeLabelClick = useCallback((edgeId: string) => {
    const e = relationshipEdges.find(re => re.id === edgeId)
    if (!e) return
    setCustomLabel(e.label)
    setCustomColor(e.color ?? SWATCHES[0])
    setEditor({ mode: 'edit', edgeId: e.id, bidirectional: !!e.bidirectional })
  }, [relationshipEdges])

  const edges: Edge[] = useMemo(() => {
    // Multiple edges between the exact same two nodes draw the exact same
    // line by default, so their labels stack on top of each other and
    // become unreadable. Fan them out with a perpendicular pixel offset per
    // pair, keyed by the unordered node pair so A→B and B→A share a group.
    const pairIndex = new Map<string, number>()
    const pairCounts = new Map<string, number>()
    for (const e of relationshipEdges) {
      const key = [e.source, e.target].sort().join('|')
      pairCounts.set(key, (pairCounts.get(key) ?? 0) + 1)
    }

    return relationshipEdges.map(e => {
      const color = e.color ?? '#9c6b1f'
      const key = [e.source, e.target].sort().join('|')
      const total = pairCounts.get(key) ?? 1
      const idx = pairIndex.get(key) ?? 0
      pairIndex.set(key, idx + 1)
      // The bow is measured from the edge's own source→target direction, so an
      // edge drawn the other way (B→A next to A→B) bends to the opposite side
      // for the same number. Flip those so every edge of a pair fans out from
      // one shared frame instead of two of them landing on the same curve.
      const flip = e.source < e.target ? 1 : -1
      const autoOffset = total > 1 ? (idx - (total - 1) / 2) * 65 * flip : 0
      // Once the user has dragged this edge's bow by hand, that wins over the
      // automatic fan-out: they've already said where they want it.
      const offset = e.manualOffset ?? autoOffset

      const arrow = { type: MarkerType.ArrowClosed, color, width: 22, height: 22, markerUnits: 'userSpaceOnUse' as const }
      return {
        id: e.id,
        source: e.source,
        target: e.target,
        // Pin each edge to the exact handle it was drawn from/to — without
        // this, a node with several handles leaves React Flow to guess
        // which one an edge belongs to, and that guess can change (making
        // an unrelated existing edge appear to jump or vanish) as soon as
        // another edge is added to the same node.
        sourceHandle: e.sourceHandle,
        targetHandle: e.targetHandle,
        label: e.label,
        type: 'fanned',
        data: { color, offset, onBendChange: updateRelationshipEdgeOffset, onLabelClick: handleEdgeLabelClick },
        // markerUnits defaults to "strokeWidth", so with the line's default
        // ~1.5px stroke the arrowhead rendered at only a couple of pixels —
        // technically present but invisible at a glance. Fixed pixel units
        // plus an explicit width/height keep it a clearly visible triangle
        // regardless of the line's own thickness.
        markerEnd: arrow,
        markerStart: e.bidirectional ? arrow : undefined,
        style: { stroke: color, strokeWidth: 2 },
        className: 'rel-edge',
      }
    })
  }, [relationshipEdges, updateRelationshipEdgeOffset, handleEdgeLabelClick])

  const handleNodesChange = useCallback((changes: NodeChange[]) => {
    setNodes(prev => applyNodeChanges(changes, prev))
    for (const change of changes) {
      if (change.type === 'position' && change.position && change.dragging === false) {
        moveRelationshipNode(change.id, change.position.x, change.position.y)
      }
      if (change.type === 'remove') {
        removeRelationshipNode(change.id)
      }
    }
  }, [moveRelationshipNode, removeRelationshipNode])

  const handleEdgesChange = useCallback((changes: EdgeChange[]) => {
    for (const change of changes) {
      if (change.type === 'remove') removeRelationshipEdge(change.id)
    }
  }, [removeRelationshipEdge])

  const closeEditor = useCallback(() => {
    setEditor(null)
    setCustomLabel('')
    setCustomColor(SWATCHES[0])
  }, [])

  const handleConnect = useCallback((connection: Connection) => {
    if (!connection.source || !connection.target) return
    setEditor({
      mode: 'create',
      source: connection.source,
      target: connection.target,
      sourceHandle: connection.sourceHandle ?? undefined,
      targetHandle: connection.targetHandle ?? undefined,
      bidirectional: false,
    })
  }, [])

  const handleEdgeClick = useCallback((_: React.MouseEvent, edge: Edge) => {
    const e = relationshipEdges.find(re => re.id === edge.id)
    setCustomLabel(String(edge.label ?? ''))
    setCustomColor((edge.data as { color?: string } | undefined)?.color ?? SWATCHES[0])
    setEditor({ mode: 'edit', edgeId: edge.id, bidirectional: !!e?.bidirectional })
  }, [relationshipEdges])

  const openAddNode = useCallback((x: number, y: number) => {
    setNodeName('')
    setNodeEditor({ mode: 'add', x, y })
  }, [])

  const handlePaneDoubleClick = useCallback((e: React.MouseEvent) => {
    if (!instanceRef.current) return
    const pos = instanceRef.current.screenToFlowPosition({ x: e.clientX, y: e.clientY })
    openAddNode(pos.x, pos.y)
  }, [openAddNode])

  // Center-ish of the seeded layout, with jitter so repeated adds don't stack exactly.
  const handleAddNodeButton = useCallback(() => {
    openAddNode(260 + Math.random() * 120 - 60, 220 + Math.random() * 120 - 60)
  }, [openAddNode])

  const handleNodeClick = useCallback((_: React.MouseEvent, node: Node) => {
    setNodeName(String((node.data as { label?: string } | undefined)?.label ?? ''))
    setNodeEditor({ mode: 'edit', id: node.id })
  }, [])

  const closeNodeEditor = useCallback(() => {
    setNodeEditor(null)
    setNodeName('')
  }, [])

  const confirmNode = useCallback(() => {
    const name = nodeName.trim()
    if (!nodeEditor || !name) return
    if (nodeEditor.mode === 'add') addRelationshipNode(name, nodeEditor.x, nodeEditor.y)
    else updateRelationshipNodeLabel(nodeEditor.id, name)
    closeNodeEditor()
  }, [nodeEditor, nodeName, addRelationshipNode, updateRelationshipNodeLabel, closeNodeEditor])

  const deleteNode = useCallback(() => {
    if (nodeEditor?.mode === 'edit') removeRelationshipNode(nodeEditor.id)
    closeNodeEditor()
  }, [nodeEditor, removeRelationshipNode, closeNodeEditor])

  const confirmEdge = useCallback((label: string, color: string) => {
    if (!editor || !label.trim()) return
    if (editor.mode === 'create') {
      addRelationshipEdge(
        editor.source!, editor.target!, label.trim(), color, editor.bidirectional,
        editor.sourceHandle, editor.targetHandle,
      )
    } else {
      updateRelationshipEdge(editor.edgeId!, label.trim(), color, editor.bidirectional)
    }
    closeEditor()
  }, [editor, addRelationshipEdge, updateRelationshipEdge, closeEditor])

  const handleDeleteEdge = useCallback(() => {
    if (editor?.mode === 'edit') removeRelationshipEdge(editor.edgeId!)
    closeEditor()
  }, [editor, removeRelationshipEdge, closeEditor])

  return (
    <div className="relationship-board">
      <div className="rel-toolbar">
        <p className="rel-hint">
          {tt('ドラッグで移動／ハンドルをドラッグして接続／クリックで編集・削除', 'Drag to move · drag a handle to connect · click to edit or delete')}
        </p>
        <button className="rel-add-node-btn" onClick={handleAddNodeButton}>
          {tt('＋ 人物・要素を追加', '+ Add person / note')}
        </button>
      </div>
      <div className="relationship-canvas" onDoubleClick={handlePaneDoubleClick}>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          connectionMode={ConnectionMode.Loose}
          onNodesChange={handleNodesChange}
          onEdgesChange={handleEdgesChange}
          onConnect={handleConnect}
          onEdgeClick={handleEdgeClick}
          onNodeClick={handleNodeClick}
          onInit={(instance) => { instanceRef.current = instance }}
          colorMode="light"
          fitView
        >
          <Controls showInteractive={false} />
        </ReactFlow>
      </div>

      {nodeEditor && (
        <NodeEditor
          mode={nodeEditor.mode}
          name={nodeName}
          onNameChange={setNodeName}
          onConfirm={confirmNode}
          onDelete={deleteNode}
          onClose={closeNodeEditor}
        />
      )}

      {editor && (
        <EdgeEditor
          mode={editor.mode}
          bidirectional={editor.bidirectional}
          label={customLabel}
          color={customColor}
          onLabelChange={setCustomLabel}
          onColorChange={setCustomColor}
          onToggleBidirectional={() => setEditor(prev => prev && { ...prev, bidirectional: !prev.bidirectional })}
          onConfirm={confirmEdge}
          onDelete={handleDeleteEdge}
          onClose={closeEditor}
        />
      )}
    </div>
  )
}
