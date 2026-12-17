import { useState, type ReactNode } from 'react'
import { Link as RouterLink } from 'react-router-dom'
import { ArrowRight, GitBranch, Pencil, ShieldCheck, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Chip } from '@/components/ui/Chip'
import { Switch } from '@/components/ui/Switch'
import { FIELD } from '@/components/workspace/field'
import { ChipRow } from '@/components/workspace/form'
import { cn } from '@/lib/cn'
import { SelectMenu } from '@/routes/autonomous/queue/Menu'
import {
  CONFIDENCE_OPTIONS,
  END,
  OPS,
  SOURCE_BY_ID,
  SOURCE_KINDS,
  START,
  capacityOf,
  conditionText,
  fmtConfidence,
  fmtSpend,
  fmtTokens,
  hasCheck,
  modelName,
  type AgentDef,
  type Fallback,
  type Link,
  type Op,
  type WorkflowDoc,
} from './data'

/* The right rail of the editor. With nothing picked it lists the links; a
 * picked agent shows what it runs with; a picked link edits its guardrail. */

export type NameOf = (id: string) => string

export function FromTo({ link, nameOf }: { link: Link; nameOf: NameOf }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5 text-sm font-medium text-default">
      <span className="truncate">{nameOf(link.from)}</span>
      <ArrowRight aria-hidden className="h-3.5 w-3.5 shrink-0 text-muted" />
      <span className="truncate">{nameOf(link.to)}</span>
    </span>
  )
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5 border-b border-subtle px-4 py-4 last:border-0">
      <h4 className="text-xs font-semibold uppercase tracking-wide text-muted">{title}</h4>
      {children}
    </section>
  )
}

export function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[120px_minmax(0,1fr)] gap-3 text-sm">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 text-default">{children}</dd>
    </div>
  )
}

// ------------------------------------------------------------- nothing

export function LinkList({ doc, nameOf, onPick }: { doc: WorkflowDoc; nameOf: NameOf; onPick: (id: string) => void }) {
  if (doc.links.length === 0) return <p className="px-4 py-4 text-sm text-muted">No links</p>
  return (
    <ul className="flex flex-col">
      {doc.links.map((l) => (
        <li key={l.id}>
          <button
            type="button"
            onClick={() => onPick(l.id)}
            className="flex w-full flex-col gap-1.5 border-b border-subtle px-4 py-2.5 text-left transition-colors duration-base hover:bg-neutral-50 focus-visible:outline-none focus-visible:shadow-focus"
          >
            <FromTo link={l} nameOf={nameOf} />
            {(l.condition || hasCheck(l.check)) && (
              <span className="flex flex-wrap gap-1">
                {l.condition && (
                  <Badge tone="brand" icon={<GitBranch aria-hidden className="h-3 w-3" />}>
                    {conditionText(l.condition)}
                  </Badge>
                )}
                {hasCheck(l.check) && (
                  <Badge tone="neutral" icon={<ShieldCheck aria-hidden className="h-3 w-3" />}>
                    Check
                  </Badge>
                )}
              </span>
            )}
          </button>
        </li>
      ))}
    </ul>
  )
}

// --------------------------------------------------------------- agent

export function AgentInspector({ agent }: { agent: AgentDef }) {
  const g = agent.guard
  const guards = [
    g.humanApproval && 'Approval before handing on',
    `Retries ${g.retries}`,
    `Timeout ${g.timeoutMin} min`,
    g.maxTokens !== null && `Token cap ${fmtTokens(g.maxTokens)}`,
    g.maxSpend !== null && `Spend cap ${fmtSpend(g.maxSpend)}`,
    g.minConfidence !== null && `Minimum confidence ${fmtConfidence(g.minConfidence)}`,
    g.maskPii.length > 0 && `Masks ${g.maskPii.join(', ')}`,
    g.blockedActions.length > 0 && `Blocks ${g.blockedActions.map((a) => SOURCE_BY_ID[a]?.label ?? a).join(', ')}`,
  ].filter(Boolean) as string[]

  return (
    <>
      <Section title="Definition">
        <dl className="flex flex-col gap-2">
          <Fact label="Role">{agent.role || 'None'}</Fact>
          <Fact label="Model">{modelName(agent.modelId)}</Fact>
          <Fact label="Agents">
            {agent.copies} × {agent.atOnce} at once ={' '}
            <span className="font-mono">{capacityOf(agent)}</span>
          </Fact>
        </dl>
      </Section>
      <Section title="Access">
        <dl className="flex flex-col gap-2">
          {SOURCE_KINDS.map((k) => {
            const list = agent.sources.filter((s) => SOURCE_BY_ID[s]?.kind === k.id)
            return (
              <Fact key={k.id} label={k.label}>
                {list.length ? list.map((s) => SOURCE_BY_ID[s].label).join(', ') : <span className="text-muted">None</span>}
              </Fact>
            )
          })}
        </dl>
      </Section>
      <Section title="Guardrails">
        <ul className="flex flex-col gap-1 text-sm text-default">
          {guards.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </Section>
    </>
  )
}

export function AgentInspectorFooter({ agentId, onRemove }: { agentId: string; onRemove: () => void }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <Button size="sm" variant="neutral" icon={<Trash2 aria-hidden className="h-3.5 w-3.5" />} onClick={onRemove}>
        Remove
      </Button>
      <RouterLink
        to={`/agents/definitions?agent=${agentId}`}
        className="inline-flex h-8 items-center gap-2 rounded-md px-3 text-sm font-medium text-brand transition-colors duration-base hover:bg-btn-text-hover focus-visible:outline-none focus-visible:shadow-focus"
      >
        <Pencil aria-hidden className="h-3.5 w-3.5" />
        Edit definition
      </RouterLink>
    </div>
  )
}

// ---------------------------------------------------------------- link

const FALLBACK_PERSON = 'person'
const FALLBACK_STOP = 'stop'

const fallbackKey = (f: Fallback) => (f.kind === 'agent' ? f.agentId : f.kind)

export function LinkInspector({
  link,
  doc,
  nameOf,
  onChange,
}: {
  link: Link
  doc: WorkflowDoc
  nameOf: NameOf
  onChange: (patch: Partial<Link>) => void
}) {
  // A link out of Start hands the task in; there is no output to guard.
  if (link.from === START) {
    return (
      <Section title="Link">
        <FromTo link={link} nameOf={nameOf} />
      </Section>
    )
  }

  const c = link.condition
  const check = link.check
  const canFail = !!c || hasCheck(check)
  const others = doc.nodes.filter((n) => n.id !== START && n.id !== END && n.id !== link.from && n.id !== link.to)

  return (
    <>
      <Section title="Link">
        <FromTo link={link} nameOf={nameOf} />
      </Section>

      <Section title="Condition">
        <div role="group" aria-label="Condition" className="flex gap-1.5">
          <Chip label="Always" selected={!c} onClick={() => onChange({ condition: null })} />
          <Chip label="Only when" selected={!!c} onClick={() => !c && onChange({ condition: { field: '', op: '=', value: '' } })} />
        </div>
        {c && (
          <div className="flex items-center gap-2">
            <input
              aria-label="Output field"
              placeholder="Field"
              value={c.field}
              onChange={(e) => onChange({ condition: { ...c, field: e.target.value } })}
              className={cn(FIELD, 'h-8 min-w-0 flex-1 py-0')}
            />
            <SelectMenu
              label="Operator"
              value={c.op}
              options={OPS.map((o) => ({ key: o, label: o }))}
              onChange={(op) => onChange({ condition: { ...c, op: op as Op } })}
              className="w-[104px]"
            />
            <input
              aria-label="Value"
              placeholder="Value"
              value={c.value}
              onChange={(e) => onChange({ condition: { ...c, value: e.target.value } })}
              className={cn(FIELD, 'h-8 w-[88px] py-0')}
            />
          </div>
        )}
      </Section>

      <Section title="Output check">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="link-required" className="text-sm text-default">
            Required fields
          </label>
          <RequiredFields
            key={link.id}
            value={check.requiredFields}
            onChange={(requiredFields) => onChange({ check: { ...check, requiredFields } })}
          />
        </div>
        <label className="flex items-center justify-between gap-3 text-sm text-default">
          Output matches its schema
          <Switch
            checked={check.schemaValid}
            onChange={() => onChange({ check: { ...check, schemaValid: !check.schemaValid } })}
            label="Output matches its schema"
          />
        </label>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm text-default">Minimum confidence</span>
          <ChipRow
            label="Minimum confidence"
            options={CONFIDENCE_OPTIONS}
            value={check.minConfidence as (typeof CONFIDENCE_OPTIONS)[number]}
            format={fmtConfidence}
            onChange={(minConfidence) => onChange({ check: { ...check, minConfidence } })}
          />
        </div>
      </Section>

      {canFail && (
        <Section title="If it fails">
          <SelectMenu
            label="If it fails"
            value={fallbackKey(link.fallback)}
            options={[
              { key: FALLBACK_PERSON, label: 'Hand to a person' },
              { key: FALLBACK_STOP, label: 'Stop the task' },
              ...others.map((n) => ({ key: n.id, label: `Send to ${nameOf(n.id)}` })),
            ]}
            onChange={(k) =>
              onChange({
                fallback: k === FALLBACK_PERSON ? { kind: 'person' } : k === FALLBACK_STOP ? { kind: 'stop' } : { kind: 'agent', agentId: k },
              })
            }
            className="w-full"
          />
        </Section>
      )}
    </>
  )
}

/** Comma-separated, kept as typed so a trailing comma survives the keystroke. */
function RequiredFields({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [text, setText] = useState(value.join(', '))
  return (
    <input
      id="link-required"
      placeholder="proposer_id, plan"
      value={text}
      onChange={(e) => {
        setText(e.target.value)
        onChange(
          e.target.value
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        )
      }}
      className={cn(FIELD, 'h-8 py-0')}
    />
  )
}
