import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ChevronDown, Plus, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Chip } from '@/components/ui/Chip'
import { Dialog } from '@/components/ui/Dialog'
import { Switch } from '@/components/ui/Switch'
import { Tabs } from '@/components/ui/Tabs'
import { ConnectorTile } from '@/components/workspace/ConnectorsMenu'
import { RailRow } from '@/components/workspace/Shell'
import { FIELD } from '@/components/workspace/field'
import { ChipRow, FormGroup, FormPage, FormRow, Stepper } from '@/components/workspace/form'
import { cn } from '@/lib/cn'
import { PROVIDER_BY_ID } from '@/routes/harness/data'
import { Menu } from '@/routes/autonomous/queue/Menu'
import {
  ACTIONS,
  CONFIDENCE_OPTIONS,
  MAX_AT_ONCE,
  MAX_COPIES,
  PICKABLE_MODELS,
  PII_FIELDS,
  RETRY_OPTIONS,
  SOURCES,
  SOURCE_BY_ID,
  SOURCE_KINDS,
  SPEND_OPTIONS,
  TIMEOUT_OPTIONS,
  TOKEN_OPTIONS,
  capacityOf,
  fmtConfidence,
  fmtSpend,
  fmtTokens,
  modelName,
  viaOf,
  type AgentDef,
  type AgentGuard,
  type SourceKind,
} from './data'
import { AgentsTabs } from './AgentsTabs'
import { actions, useAgentsStore, workflowsUsing } from './store'

type KindLabel = (typeof SOURCE_KINDS)[number]['label']

/**
 * Agent definitions: every agent on the left, the picked one's definition on
 * the right. Changes apply at once and are kept across reloads; there is no
 * save step. The selection is in `?agent=` so a workflow can link to one.
 */
export function Definitions() {
  const state = useAgentsStore()
  const { agents } = state
  const [params, setParams] = useSearchParams()
  const picked = params.get('agent')
  const agent = agents.find((a) => a.id === picked) ?? agents[0]
  const select = (id: string) => setParams({ agent: id }, { replace: true })
  const [confirmDelete, setConfirmDelete] = useState(false)

  const add = () => select(actions.addAgent())

  return (
    <div className="relative flex h-full flex-col overflow-hidden bg-surface-card">
      <AgentsTabs value="Definitions" />
      <div className="grid min-h-0 flex-1 grid-cols-[280px_minmax(0,1fr)]">
        <nav aria-label="Agents" className="flex min-h-0 flex-col border-r border-default">
          <div className="flex shrink-0 items-center gap-2 border-b border-default px-4 py-4">
            <div className="min-w-0 flex-1">
              <h1 className="text-md font-semibold text-default">Agents</h1>
              <p className="font-mono text-xs text-subtle">{agents.length} defined</p>
            </div>
            <Button size="sm" variant="neutral" icon={<Plus aria-hidden className="h-3.5 w-3.5" />} onClick={add}>
              New agent
            </Button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {agents.map((a) => (
              <RailRow key={a.id} selected={agent?.id === a.id} onClick={() => select(a.id)}>
                <span className="truncate text-sm font-medium text-default">{a.name}</span>
                <span className="truncate font-mono text-xs text-subtle">
                  {modelName(a.modelId)} · {a.copies}×{a.atOnce}
                </span>
              </RailRow>
            ))}
          </div>
        </nav>

        <div className="min-h-0 overflow-y-auto">
          {agent ? (
            <div key={agent.id} className="animate-view-in">
              <AgentForm
                agent={agent}
                onChange={(patch) => actions.updateAgent(agent.id, patch)}
                onDelete={() => setConfirmDelete(true)}
              />
            </div>
          ) : (
            <div className="flex h-full items-center justify-center">
              <Button icon={<Plus aria-hidden className="h-4 w-4" />} onClick={add}>
                New agent
              </Button>
            </div>
          )}
        </div>
      </div>

      {confirmDelete && agent && (
        <DeleteDialog
          agent={agent}
          usedIn={workflowsUsing(state, agent.id).map((w) => w.name)}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() => {
            const next = agents.find((a) => a.id !== agent.id)
            actions.deleteAgent(agent.id)
            setConfirmDelete(false)
            if (next) select(next.id)
          }}
        />
      )}
    </div>
  )
}

function DeleteDialog({
  agent,
  usedIn,
  onCancel,
  onConfirm,
}: {
  agent: AgentDef
  usedIn: string[]
  onCancel: () => void
  onConfirm: () => void
}) {
  return (
    <Dialog
      title={`Delete ${agent.name}?`}
      onClose={onCancel}
      width="max-w-[480px]"
      footer={
        <>
          <Button size="sm" variant="neutral" onClick={onCancel}>
            Cancel
          </Button>
          <Button size="sm" variant="destructive" onClick={onConfirm}>
            Delete agent
          </Button>
        </>
      }
    >
      {usedIn.length > 0 && (
        <p className="text-base text-default">It is removed from {usedIn.join(', ')}, with every link to and from it.</p>
      )}
    </Dialog>
  )
}

// ---------------------------------------------------------------- form

function AgentForm({
  agent,
  onChange,
  onDelete,
}: {
  agent: AgentDef
  onChange: (patch: Partial<AgentDef>) => void
  onDelete: () => void
}) {
  const g = agent.guard
  const setGuard = (patch: Partial<AgentGuard>) => onChange({ guard: { ...g, ...patch } })

  return (
    <FormPage
      title={agent.name || 'Untitled agent'}
      eyebrow={agent.role || 'No role'}
      trailing={
        <Button size="sm" variant="neutral" icon={<Trash2 aria-hidden className="h-3.5 w-3.5" />} onClick={onDelete}>
          Delete
        </Button>
      }
    >
      <FormGroup title="Role">
        <FormRow label="Name" htmlFor="agent-name">
          <input id="agent-name" value={agent.name} onChange={(e) => onChange({ name: e.target.value })} className={FIELD} />
        </FormRow>
        <FormRow label="Role" htmlFor="agent-role">
          <input id="agent-role" value={agent.role} onChange={(e) => onChange({ role: e.target.value })} className={FIELD} />
        </FormRow>
        <div className="flex flex-col gap-2 pt-3">
          <label htmlFor="agent-task" className="text-sm text-default">
            Task
          </label>
          <textarea
            id="agent-task"
            rows={3}
            value={agent.task}
            onChange={(e) => onChange({ task: e.target.value })}
            className={cn(FIELD, 'resize-y')}
          />
        </div>
      </FormGroup>

      <FormGroup title="Capacity" aside={`${capacityOf(agent)} tasks at once`}>
        <FormRow label="Number of agents">
          <Stepper
            value={agent.copies}
            min={1}
            max={MAX_COPIES}
            label="Number of agents"
            onChange={(copies) => onChange({ copies })}
          />
        </FormRow>
        <FormRow label="Tasks at once, per agent">
          <Stepper
            value={agent.atOnce}
            min={1}
            max={MAX_AT_ONCE}
            label="Tasks at once, per agent"
            onChange={(atOnce) => onChange({ atOnce })}
          />
        </FormRow>
      </FormGroup>

      <FormGroup title="Model">
        <FormRow label="Model" htmlFor="agent-model">
          <ModelMenu value={agent.modelId} onChange={(modelId) => onChange({ modelId })} />
        </FormRow>
      </FormGroup>

      <Access agent={agent} onChange={(sources) => onChange({ sources })} />

      <FormGroup title="Guardrails">
        <FormRow label="Approve before handing on">
          <Switch
            checked={g.humanApproval}
            onChange={() => setGuard({ humanApproval: !g.humanApproval })}
            label="Approve before handing on"
          />
        </FormRow>
        <FormRow label="Retries on tool failure">
          <ChipRow
            label="Retries on tool failure"
            options={RETRY_OPTIONS}
            value={g.retries as (typeof RETRY_OPTIONS)[number]}
            format={String}
            onChange={(retries) => setGuard({ retries })}
          />
        </FormRow>
        <FormRow label="Timeout per task">
          <ChipRow
            label="Timeout per task"
            options={TIMEOUT_OPTIONS}
            value={g.timeoutMin as (typeof TIMEOUT_OPTIONS)[number]}
            format={(n) => `${n} min`}
            onChange={(timeoutMin) => setGuard({ timeoutMin })}
          />
        </FormRow>
        <FormRow label="Token cap per task">
          <ChipRow
            label="Token cap per task"
            options={TOKEN_OPTIONS}
            value={g.maxTokens as (typeof TOKEN_OPTIONS)[number]}
            format={fmtTokens}
            onChange={(maxTokens) => setGuard({ maxTokens })}
          />
        </FormRow>
        <FormRow label="Spend cap per task">
          <ChipRow
            label="Spend cap per task"
            options={SPEND_OPTIONS}
            value={g.maxSpend as (typeof SPEND_OPTIONS)[number]}
            format={fmtSpend}
            onChange={(maxSpend) => setGuard({ maxSpend })}
          />
        </FormRow>
        <FormRow label="Minimum confidence">
          <ChipRow
            label="Minimum confidence"
            options={CONFIDENCE_OPTIONS}
            value={g.minConfidence as (typeof CONFIDENCE_OPTIONS)[number]}
            format={fmtConfidence}
            onChange={(minConfidence) => setGuard({ minConfidence })}
          />
        </FormRow>
        <FormRow label="Mask personal data">
          <div role="group" aria-label="Mask personal data" className="flex flex-wrap gap-1.5">
            {PII_FIELDS.map((f) => {
              const on = g.maskPii.includes(f)
              return (
                <Chip
                  key={f}
                  label={f}
                  selected={on}
                  onClick={() =>
                    setGuard({
                      maskPii: on ? g.maskPii.filter((x) => x !== f) : [...g.maskPii, f],
                    })
                  }
                />
              )
            })}
          </div>
        </FormRow>
        <FormRow label="Blocked actions">
          <BlockedMenu
            value={g.blockedActions}
            onChange={(blockedActions) =>
              onChange({
                guard: { ...g, blockedActions },
                // A blocked action cannot stay granted.
                sources: agent.sources.filter((s) => !blockedActions.includes(s)),
              })
            }
          />
        </FormRow>
      </FormGroup>
    </FormPage>
  )
}

function ModelMenu({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  return (
    <Menu
      label="Model"
      value={value}
      items={PICKABLE_MODELS.map((m) => ({
        key: m.id,
        label: m.name,
        meta: PROVIDER_BY_ID[m.providerId]?.name,
      }))}
      onSelect={onChange}
      trigger={({ open, toggle }) => (
        <button
          id="agent-model"
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={toggle}
          className={cn(
            FIELD.replace('w-full ', ''),
            'flex h-8 w-[320px] items-center justify-between gap-2 py-0 text-left',
            open && 'border-focus shadow-focus-field',
          )}
        >
          <span className="truncate">{modelName(value)}</span>
          <ChevronDown aria-hidden className="h-3.5 w-3.5 shrink-0 text-muted" />
        </button>
      )}
    />
  )
}

function BlockedMenu({ value, onChange }: { value: string[]; onChange: (ids: string[]) => void }) {
  const first = value[0] && SOURCE_BY_ID[value[0]]?.label
  const summary = value.length === 0 ? 'None' : value.length === 1 ? first : `${first}, +${value.length - 1}`
  return (
    <Menu
      label="Blocked actions"
      items={ACTIONS.map((a) => ({
        key: a.id,
        label: a.label,
        checked: value.includes(a.id),
      }))}
      onSelect={(id) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id])}
      trigger={({ open, toggle }) => (
        <button
          type="button"
          aria-label="Blocked actions"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={toggle}
          className={cn(
            FIELD.replace('w-full ', ''),
            'flex h-8 w-[320px] items-center justify-between gap-2 py-0 text-left',
            open && 'border-focus shadow-focus-field',
          )}
        >
          <span className={cn('truncate', value.length === 0 && 'text-muted')}>{summary}</span>
          <ChevronDown aria-hidden className="h-3.5 w-3.5 shrink-0 text-muted" />
        </button>
      )}
    />
  )
}

// -------------------------------------------------------------- access

function Access({ agent, onChange }: { agent: AgentDef; onChange: (sources: string[]) => void }) {
  const [tab, setTab] = useState<KindLabel>('Databases')
  const kind = SOURCE_KINDS.find((k) => k.label === tab)!.id as SourceKind
  const counts = Object.fromEntries(
    SOURCE_KINDS.map((k) => [k.label, agent.sources.filter((s) => SOURCE_BY_ID[s]?.kind === k.id).length]),
  ) as Record<KindLabel, number>

  return (
    <FormGroup title="Access" aside={`${agent.sources.length} of ${SOURCES.length}`}>
      <div className="border-b border-subtle">
        <Tabs options={SOURCE_KINDS.map((k) => k.label)} value={tab} onChange={setTab} aria-label="Source type" counts={counts} />
      </div>
      <ul className="flex flex-col">
        {SOURCES.filter((s) => s.kind === kind).map((s) => {
          const via = viaOf(s.via)
          const on = agent.sources.includes(s.id)
          const blocked = agent.guard.blockedActions.includes(s.id)
          return (
            <li key={s.id} className="flex h-12 items-center gap-3 border-b border-subtle last:border-0">
              <ConnectorTile item={via} />
              <span className="min-w-0 truncate text-sm text-default">{s.label}</span>
              <span className="shrink-0 font-mono text-xs text-muted">{via.label}</span>
              {via.status && <Badge tone={via.status.tone}>{via.status.label}</Badge>}
              <span className="ml-auto flex shrink-0 justify-end">
                {blocked ? (
                  <Badge tone="danger">Blocked</Badge>
                ) : (
                  <Switch
                    checked={on}
                    onChange={() => onChange(on ? agent.sources.filter((x) => x !== s.id) : [...agent.sources, s.id])}
                    label={`Give ${agent.name} ${s.label}`}
                  />
                )}
              </span>
            </li>
          )
        })}
      </ul>
    </FormGroup>
  )
}
