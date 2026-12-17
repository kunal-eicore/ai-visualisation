import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import { Link as RouterLink, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  Background,
  BackgroundVariant,
  MarkerType,
  ReactFlow,
  ReactFlowProvider,
  applyNodeChanges,
  useReactFlow,
  type Connection,
  type Edge,
  type NodeChange,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { ArrowLeft, Bot, Maximize, Minus, Plus, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Chip } from '@/components/ui/Chip'
import { Dialog } from '@/components/ui/Dialog'
import { Region, Workspace } from '@/components/workspace/Shell'
import { cn } from '@/lib/cn'
import { AGENT_H, AGENT_W, EDGE_TYPES, NODE_TYPES, type CanvasNode, type LinkEdgeT } from './canvas'
import { END, START, fmtWhen, modelName, newLink, statusOf, type AgentDef, type AgentWorkflow, type Link } from './data'
import { AgentInspector, AgentInspectorFooter, LinkInspector, LinkList } from './Inspector'
import { actions, useAgentsStore } from './store'
import { CASE_BY_ID, caseName, caseRef } from './test/engine'
import { CaseResult, SuiteActions, SuiteRail, useTests } from './test/TestMode'

const DRAG_TYPE = 'application/x-agent'

type Sel = { kind: 'node' | 'edge'; id: string } | null

/**
 * One agent workflow on a React Flow canvas. Agents come from the palette on
 * the left (drag, or the add button); a handle-to-handle drag links one
 * agent's output to the next; the right rail edits the picked link's
 * guardrail. Every change lands on the draft at once; Publish copies the
 * draft over the published workflow.
 */
export function WorkflowEditor() {
  const { id } = useParams()
  const state = useAgentsStore()
  const wf = state.workflows.find((w) => w.id === id)
  if (!wf) return <Navigate to="/agents/workflows" replace />
  return (
    <ReactFlowProvider>
      <Editor key={wf.id} wf={wf} agents={state.agents} />
    </ReactFlowProvider>
  )
}

function Editor({ wf, agents }: { wf: AgentWorkflow; agents: AgentDef[] }) {
  const navigate = useNavigate()
  const rf = useReactFlow()
  const canvasRef = useRef<HTMLDivElement>(null)
  const [sel, setSel] = useState<Sel>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const doc = wf.draft
  const status = statusOf(wf)
  const byId = useMemo(() => Object.fromEntries(agents.map((a) => [a.id, a])), [agents])
  const placed = useMemo(() => new Set(doc.nodes.map((n) => n.id)), [doc])
  const nameOf = useCallback(
    (nid: string) => (nid === START ? 'Start' : nid === END ? 'End' : (byId[nid]?.name ?? 'Unknown agent')),
    [byId],
  )
  const edit = (fn: Parameters<typeof actions.editDraft>[1]) => actions.editDraft(wf.id, fn)

  // ------------------------------------------------------------- mode
  // Build edits the draft; Test runs the suite against it with the canvas
  // read-only. Held in `?mode=test`.
  const [params, setParams] = useSearchParams()
  const testing = params.get('mode') === 'test'
  const setMode = (test: boolean) => {
    setSel(null)
    setParams(test ? { mode: 'test' } : {}, { replace: true })
  }
  const t = useTests(wf, byId, nameOf)
  const [pickedCase, setPickedCase] = useState<string | null>(null)
  const caseId = pickedCase && t.tests.cases.includes(pickedCase) ? pickedCase : (t.tests.cases[0] ?? null)
  const caseRun = testing && caseId ? t.runOf(caseId) : undefined

  // ------------------------------------------------------------ nodes
  // Kept in state so React Flow's measurements survive a rebuild; positions
  // come from the draft except mid-drag.
  const [nodes, setNodes] = useState<CanvasNode[]>([])
  useEffect(() => {
    setNodes((prev) => {
      const old = new Map(prev.map((n) => [n.id, n]))
      return doc.nodes
        .filter((n) => n.id === START || n.id === END || byId[n.id])
        .map((n) => {
          const p = old.get(n.id)
          const common = {
            id: n.id,
            position: { x: n.x, y: n.y },
            selected: !testing && sel?.kind === 'node' && sel.id === n.id,
            measured: p?.measured,
          }
          const test = caseRun && {
            on: caseRun.path.includes(n.id),
            ended: caseRun.end.kind !== 'end' && caseRun.end.at === n.id ? caseRun.end.kind : undefined,
          }
          if (n.id === START) return { ...common, type: 'start', data: { test }, deletable: false } as CanvasNode
          if (n.id === END) return { ...common, type: 'end', data: { test }, deletable: false } as CanvasNode
          return { ...common, type: 'agent', data: { agent: byId[n.id], test } } as CanvasNode
        })
    })
  }, [doc, byId, sel, testing, caseRun])

  const onNodesChange = (changes: NodeChange<CanvasNode>[]) =>
    setNodes((nds) =>
      applyNodeChanges(
        changes.filter((c) => c.type === 'position' || c.type === 'dimensions'),
        nds,
      ),
    )

  const onNodeDragStop = (_: unknown, __: unknown, moved: CanvasNode[]) => {
    const at = new Map(moved.map((n) => [n.id, n.position]))
    edit((d) => ({
      ...d,
      nodes: d.nodes.map((n) => {
        const p = at.get(n.id)
        return p ? { ...n, x: Math.round(p.x), y: Math.round(p.y) } : n
      }),
    }))
  }

  // ------------------------------------------------------------ edges
  const pickEdge = useCallback((eid: string) => setSel({ kind: 'edge', id: eid }), [])
  const edges = useMemo<LinkEdgeT[]>(
    () =>
      doc.links.map((l) => {
        const selected = !testing && sel?.kind === 'edge' && sel.id === l.id
        const taken = !!caseRun?.links.includes(l.id)
        const hit = !!caseRun?.hits.some((h) => h.on === l.id && h.tone !== 'info')
        return {
          id: l.id,
          source: l.from,
          target: l.to,
          type: 'link',
          selected,
          className: caseRun ? (taken ? 'ag-taken' : hit ? undefined : 'ag-dim') : undefined,
          data: { link: l, guarded: l.from !== START, onSelect: pickEdge, readOnly: testing, hit, dim: !!caseRun && !taken && !hit },
          markerEnd: {
            type: MarkerType.ArrowClosed,
            width: 16,
            height: 16,
            color: selected || taken ? 'var(--ag-edge-selected)' : 'var(--ag-edge)',
          },
        }
      }),
    [doc, sel, pickEdge, testing, caseRun],
  )

  const validConnection = (c: Connection | Edge) =>
    c.source !== c.target &&
    c.target !== START &&
    c.source !== END &&
    !doc.links.some((l) => l.from === c.source && l.to === c.target)

  const onConnect = (c: Connection) => {
    if (!validConnection(c)) return
    const link = newLink(c.source, c.target)
    edit((d) => ({ ...d, links: [...d.links, link] }))
    setSel({ kind: 'edge', id: link.id })
  }

  const updateLink = (lid: string, patch: Partial<Link>) =>
    edit((d) => ({ ...d, links: d.links.map((l) => (l.id === lid ? { ...l, ...patch } : l)) }))
  const deleteLinks = (ids: string[]) => {
    edit((d) => ({ ...d, links: d.links.filter((l) => !ids.includes(l.id)) }))
    setSel(null)
  }
  const removeAgent = (aid: string) => {
    actions.removeFromDraft(wf.id, aid)
    setSel(null)
  }

  // ---------------------------------------------------------- placing
  const place = (aid: string, x: number, y: number) => {
    if (placed.has(aid)) return
    edit((d) => ({ ...d, nodes: [...d.nodes, { id: aid, x: Math.round(x - AGENT_W / 2), y: Math.round(y - AGENT_H / 2) }] }))
    setSel({ kind: 'node', id: aid })
  }

  const onDrop = (e: DragEvent) => {
    const aid = e.dataTransfer.getData(DRAG_TYPE)
    if (!aid) return
    e.preventDefault()
    const p = rf.screenToFlowPosition({ x: e.clientX, y: e.clientY })
    place(aid, p.x, p.y)
  }

  /** The add button drops the agent in the middle of what is on screen. */
  const addToCentre = (aid: string) => {
    const r = canvasRef.current?.getBoundingClientRect()
    if (!r) return
    const p = rf.screenToFlowPosition({ x: r.left + r.width / 2, y: r.top + r.height / 2 })
    // Step down until the card sits clear of every other one, so it never
    // lands on top of a card and hides its handles.
    const gap = 24
    const clash = (y: number) =>
      nodes.some((n) => {
        const w = n.measured?.width ?? AGENT_W
        const h = n.measured?.height ?? AGENT_H
        const left = p.x - AGENT_W / 2
        const top = y - AGENT_H / 2
        return (
          left < n.position.x + w + gap &&
          n.position.x < left + AGENT_W + gap &&
          top < n.position.y + h + gap &&
          n.position.y < top + AGENT_H + gap
        )
      })
    let y = p.y
    for (let i = 0; i < 40 && clash(y); i++) y += 40
    place(aid, p.x, y)
  }

  const focusNode = (aid: string) => {
    const n = doc.nodes.find((x) => x.id === aid)
    if (!n) return
    setSel({ kind: 'node', id: aid })
    rf.setCenter(n.x + AGENT_W / 2, n.y + AGENT_H / 2, { zoom: rf.getZoom(), duration: 300 })
  }

  // -------------------------------------------------------- inspector
  const selAgent = sel?.kind === 'node' ? byId[sel.id] : undefined
  const selLink = sel?.kind === 'edge' ? doc.links.find((l) => l.id === sel.id) : undefined
  const agentCount = doc.nodes.filter((n) => byId[n.id]).length

  return (
    <div className="ag-canvas relative flex h-full min-h-0 flex-col overflow-hidden">
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-default bg-surface-card px-4">
        <RouterLink
          to="/agents/workflows"
          aria-label="Back to workflows"
          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-btn-neutral bg-btn-neutral text-default transition-colors duration-base hover:bg-btn-neutral-hover focus-visible:outline-none focus-visible:shadow-focus"
        >
          <ArrowLeft aria-hidden className="h-3.5 w-3.5" />
        </RouterLink>
        <input
          aria-label="Workflow name"
          value={wf.name}
          onChange={(e) => actions.renameWorkflow(wf.id, e.target.value)}
          className="h-8 w-[320px] rounded-md border border-transparent bg-transparent px-2 text-md font-semibold text-default transition-colors duration-base hover:border-default focus:border-focus focus:outline-none focus:shadow-focus-field"
        />
        <Badge tone={status.tone}>{status.label}</Badge>
        <div role="group" aria-label="Mode" className="ml-4 flex gap-1.5">
          <Chip label="Build" selected={!testing} onClick={() => setMode(false)} />
          <Chip label="Test" selected={testing} onClick={() => setMode(true)} />
        </div>
        <div className="ml-auto flex items-center gap-2">
          <Button
            size="sm"
            variant="neutral"
            icon={<Trash2 aria-hidden className="h-3.5 w-3.5" />}
            onClick={() => setConfirmDelete(true)}
          >
            Delete
          </Button>
          {wf.published && status.label !== 'Published' && (
            <Button
              size="sm"
              variant="neutral"
              onClick={() => {
                actions.discard(wf.id)
                setSel(null)
              }}
            >
              Discard changes
            </Button>
          )}
          <Button size="sm" disabled={status.label === 'Published'} onClick={() => actions.publish(wf.id)}>
            Publish
          </Button>
        </div>
      </header>

      <Workspace cols="xl:grid-cols-[264px_minmax(0,1fr)_360px]">
        {testing ? (
          <Region
            title="Test suite"
            meta={`${t.tests.cases.length} cases`}
            pad={false}
            actions={<SuiteActions wfId={wf.id} t={t} />}
            footer={
              <span className="font-mono text-xs text-subtle">
                {t.tests.baselineAt ? `Baseline ${fmtWhen(t.tests.baselineAt)}` : 'No baseline'}
              </span>
            }
          >
            <SuiteRail wfId={wf.id} t={t} selected={caseId} onSelect={setPickedCase} nameOf={nameOf} />
          </Region>
        ) : (
          <Region
            title="Agents"
            meta={`${agentCount} of ${agents.length} placed`}
            pad={false}
            footer={
              <RouterLink
                to="/agents/definitions"
                className="text-sm font-medium text-brand hover:underline focus-visible:outline-none focus-visible:shadow-focus"
              >
                Manage agents
              </RouterLink>
            }
          >
            <ul className="flex flex-col">
              {agents.map((a) => (
                <PaletteRow
                  key={a.id}
                  agent={a}
                  placed={placed.has(a.id)}
                  selected={sel?.kind === 'node' && sel.id === a.id}
                  onAdd={() => addToCentre(a.id)}
                  onFocus={() => focusNode(a.id)}
                />
              ))}
            </ul>
          </Region>
        )}

        <Region
          title="Canvas"
          meta={`${agentCount} agents · ${doc.links.length} links`}
          sunken
          pad={false}
          actions={<ZoomButtons />}
        >
          <div ref={canvasRef} className="h-full min-h-[480px]" onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
            <ReactFlow<CanvasNode, LinkEdgeT>
              nodes={nodes}
              edges={edges}
              nodeTypes={NODE_TYPES}
              edgeTypes={EDGE_TYPES}
              onNodesChange={onNodesChange}
              onNodeDragStop={onNodeDragStop}
              onNodeClick={testing ? undefined : (_, n) => setSel(n.type === 'agent' ? { kind: 'node', id: n.id } : null)}
              onEdgeClick={testing ? undefined : (_, e) => setSel({ kind: 'edge', id: e.id })}
              onPaneClick={() => setSel(null)}
              onConnect={onConnect}
              isValidConnection={validConnection}
              onNodesDelete={(ns) => ns.forEach((n) => removeAgent(n.id))}
              onEdgesDelete={(es) => deleteLinks(es.map((e) => e.id))}
              nodesDraggable={!testing}
              nodesConnectable={!testing}
              elementsSelectable={!testing}
              deleteKeyCode={testing ? null : ['Backspace', 'Delete']}
              multiSelectionKeyCode={null}
              selectionKeyCode={null}
              fitView
              fitViewOptions={{ padding: 0.15, maxZoom: 1 }}
              minZoom={0.3}
              maxZoom={1.5}
            >
              <Background variant={BackgroundVariant.Dots} gap={20} size={1.5} />
            </ReactFlow>
          </div>
        </Region>

        {testing ? (
          <Region
            title={caseId && CASE_BY_ID[caseId] ? caseName(CASE_BY_ID[caseId]) : 'Result'}
            meta={caseId && CASE_BY_ID[caseId] ? caseRef(CASE_BY_ID[caseId]) : undefined}
            pad={false}
          >
            {caseId ? (
              <div key={caseId} className="animate-view-in">
                <CaseResult caseId={caseId} t={t} wf={wf} nameOf={nameOf} />
              </div>
            ) : (
              <p className="px-4 py-4 text-sm text-muted">No cases</p>
            )}
          </Region>
        ) : (
          <Region
            title={selAgent ? selAgent.name : selLink ? 'Link guardrail' : 'Links'}
            meta={!selAgent && !selLink ? String(doc.links.length) : undefined}
            pad={false}
            footer={
              selAgent ? (
                <AgentInspectorFooter agentId={selAgent.id} onRemove={() => removeAgent(selAgent.id)} />
              ) : selLink ? (
                <Button
                  size="sm"
                  variant="neutral"
                  icon={<Trash2 aria-hidden className="h-3.5 w-3.5" />}
                  onClick={() => deleteLinks([selLink.id])}
                >
                  Delete link
                </Button>
              ) : undefined
            }
          >
            <div key={sel?.id ?? 'none'} className="animate-view-in">
              {selAgent ? (
                <AgentInspector agent={selAgent} />
              ) : selLink ? (
                <LinkInspector link={selLink} doc={doc} nameOf={nameOf} onChange={(p) => updateLink(selLink.id, p)} />
              ) : (
                <LinkList doc={doc} nameOf={nameOf} onPick={pickEdge} />
              )}
            </div>
          </Region>
        )}
      </Workspace>

      {confirmDelete && (
        <Dialog
          title={`Delete ${wf.name}?`}
          onClose={() => setConfirmDelete(false)}
          width="max-w-[480px]"
          footer={
            <>
              <Button size="sm" variant="neutral" onClick={() => setConfirmDelete(false)}>
                Cancel
              </Button>
              <Button
                size="sm"
                variant="destructive"
                onClick={() => {
                  actions.deleteWorkflow(wf.id)
                  navigate('/agents/workflows')
                }}
              >
                Delete workflow
              </Button>
            </>
          }
        >
          <p className="text-base text-default">Its agents stay defined.</p>
        </Dialog>
      )}
    </div>
  )
}

function PaletteRow({
  agent,
  placed,
  selected,
  onAdd,
  onFocus,
}: {
  agent: AgentDef
  placed: boolean
  selected: boolean
  onAdd: () => void
  onFocus: () => void
}) {
  return (
    <li
      draggable={!placed}
      onDragStart={(e) => {
        e.dataTransfer.setData(DRAG_TYPE, agent.id)
        e.dataTransfer.effectAllowed = 'move'
      }}
      className={cn(
        'relative flex items-center gap-2.5 border-b border-subtle px-3 py-2.5 pl-4 transition-colors duration-base',
        placed ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing',
        selected ? 'bg-brand-50' : 'hover:bg-neutral-50',
      )}
      onClick={placed ? onFocus : undefined}
    >
      <span aria-hidden className={cn('absolute bottom-0 left-0 top-0 w-1', selected ? 'bg-brand-500' : 'bg-transparent')} />
      <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-brand bg-brand-bg text-brand-fg">
        <Bot aria-hidden className="h-3.5 w-3.5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-default">{agent.name}</span>
        <span className="block truncate font-mono text-xs text-subtle">{modelName(agent.modelId)}</span>
      </span>
      {placed ? (
        <Badge tone="neutral">Placed</Badge>
      ) : (
        <button
          type="button"
          aria-label={`Add ${agent.name} to the canvas`}
          onClick={onAdd}
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-btn-neutral bg-btn-neutral text-default transition-colors duration-base hover:bg-btn-neutral-hover focus-visible:outline-none focus-visible:shadow-focus"
        >
          <Plus aria-hidden className="h-3.5 w-3.5" />
        </button>
      )}
    </li>
  )
}

function ZoomButtons() {
  const rf = useReactFlow()
  const btn =
    'inline-flex h-7 w-7 items-center justify-center rounded-md text-muted transition-colors duration-base hover:bg-neutral-100 hover:text-default focus-visible:outline-none focus-visible:shadow-focus'
  return (
    <div className="flex items-center gap-0.5">
      <button type="button" aria-label="Zoom out" onClick={() => rf.zoomOut({ duration: 200 })} className={btn}>
        <Minus aria-hidden className="h-3.5 w-3.5" />
      </button>
      <button type="button" aria-label="Zoom in" onClick={() => rf.zoomIn({ duration: 200 })} className={btn}>
        <Plus aria-hidden className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        aria-label="Fit to screen"
        onClick={() => rf.fitView({ padding: 0.15, maxZoom: 1, duration: 300 })}
        className={btn}
      >
        <Maximize aria-hidden className="h-3.5 w-3.5" />
      </button>
    </div>
  )
}
