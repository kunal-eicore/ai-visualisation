import {
  BaseEdge,
  EdgeLabelRenderer,
  Handle,
  Position,
  getSmoothStepPath,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
} from '@xyflow/react'
import { Bot, Flag, GitBranch, Play, ShieldCheck, TriangleAlert, UserCheck } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { cn } from '@/lib/cn'
import { conditionText, hasCheck, modelName, type AgentDef, type Link } from './data'

/** Agent cards and the two terminals, and the link edge that carries a guardrail. */

export const AGENT_W = 232
export const AGENT_H = 84

/** How a node reads under a test case: on its path, off it, or where it ended. */
export type TestMark = { on: boolean; ended?: 'person' | 'stop' }

export type AgentNodeT = Node<{ agent: AgentDef; test?: TestMark }, 'agent'>
export type TerminalNodeT = Node<{ test?: TestMark }, 'start' | 'end'>
export type CanvasNode = AgentNodeT | TerminalNodeT

export type LinkEdgeT = Edge<
  { link: Link; guarded: boolean; onSelect: (id: string) => void; readOnly?: boolean; hit?: boolean; dim?: boolean },
  'link'
>

const ENDED = { person: { label: 'Handed to a person', tone: 'warning' }, stop: { label: 'Stopped', tone: 'danger' } } as const

function AgentNode({ data, selected }: NodeProps<AgentNodeT>) {
  const a = data.agent
  const t = data.test
  return (
    <div
      style={{ width: AGENT_W }}
      className={cn(
        'ag-node relative flex flex-col rounded-lg border bg-surface-card shadow-card transition-[border-color,opacity] duration-base',
        t
          ? t.on
            ? 'border-brand-500'
            : 'border-default opacity-40'
          : selected
            ? 'border-brand-500 ring-2 ring-brand-200'
            : 'border-default hover:border-strong',
      )}
    >
      {t?.ended && (
        <span className="absolute left-full top-1/2 ml-3 -translate-y-1/2 whitespace-nowrap">
          <Badge tone={ENDED[t.ended].tone}>{ENDED[t.ended].label}</Badge>
        </span>
      )}
      <Handle type="target" position={Position.Top} />
      <div className="flex items-center gap-2.5 px-3 py-2.5">
        <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-brand bg-brand-bg text-brand-fg">
          <Bot aria-hidden className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-default">{a.name}</p>
          <p className="truncate font-mono text-xs text-subtle">{a.role || 'No role'}</p>
        </div>
        {a.guard.humanApproval && (
          <UserCheck aria-label="Approval before handing on" className="h-3.5 w-3.5 shrink-0 text-muted" />
        )}
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-subtle px-3 py-1.5 font-mono text-xs text-muted">
        <span className="truncate">{modelName(a.modelId)}</span>
        <span className="shrink-0">
          {a.copies}×{a.atOnce}
        </span>
      </div>
      <Handle type="source" position={Position.Bottom} />
    </div>
  )
}

function TerminalNode({ type, selected, data }: NodeProps<TerminalNodeT>) {
  const start = type === 'start'
  const Icon = start ? Play : Flag
  const t = data.test
  return (
    <div
      className={cn(
        'ag-node inline-flex h-10 items-center gap-2 rounded-full border bg-surface-card px-4 text-sm font-semibold text-default shadow-card transition-[border-color,opacity] duration-base',
        t ? (t.on ? 'border-brand-500' : 'border-strong opacity-40') : selected ? 'border-brand-500' : 'border-strong',
      )}
    >
      {!start && <Handle type="target" position={Position.Top} />}
      <Icon aria-hidden className="h-3.5 w-3.5 text-muted" />
      {start ? 'Start' : 'End'}
      {start && <Handle type="source" position={Position.Bottom} />}
    </div>
  )
}

export const NODE_TYPES = { agent: AgentNode, start: TerminalNode, end: TerminalNode }

function LinkEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  markerEnd,
  selected,
  data,
}: EdgeProps<LinkEdgeT>) {
  const [path, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    borderRadius: 8,
    offset: 24,
  })
  const link = data?.link
  const showCheck = !!link && data?.guarded && hasCheck(link.check)
  const showCond = !!link?.condition
  const hit = !!data?.hit

  return (
    <>
      <BaseEdge id={id} path={path} markerEnd={markerEnd} interactionWidth={24} />
      {(showCond || showCheck || hit) && (
        <EdgeLabelRenderer>
          <button
            type="button"
            onClick={() => data?.onSelect(id)}
            aria-label="Select link"
            tabIndex={data?.readOnly ? -1 : undefined}
            className={cn(
              'nodrag nopan absolute flex items-center gap-1 rounded-md focus-visible:outline-none focus-visible:shadow-focus',
              data?.readOnly ? 'pointer-events-none' : 'pointer-events-auto',
              data?.dim && 'opacity-40',
              selected && 'ring-2 ring-brand-200',
            )}
            style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}
          >
            {showCond && (
              <Badge tone="brand" icon={<GitBranch aria-hidden className="h-3 w-3" />}>
                {conditionText(link!.condition!)}
              </Badge>
            )}
            {showCheck && (
              <Badge tone="neutral" icon={<ShieldCheck aria-hidden className="h-3 w-3" />}>
                Check
              </Badge>
            )}
            {hit && (
              <Badge tone="warning" icon={<TriangleAlert aria-hidden className="h-3 w-3" />}>
                Fired
              </Badge>
            )}
          </button>
        </EdgeLabelRenderer>
      )}
    </>
  )
}

export const EDGE_TYPES = { link: LinkEdge }
