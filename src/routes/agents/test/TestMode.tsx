import { Fragment, useState, type ReactNode } from 'react'
import { ArrowRight, ChevronDown, ChevronRight, Play, Plus, X } from 'lucide-react'
import { Badge, type Tone } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'
import { Menu } from '@/routes/autonomous/queue/Menu'
import { prettifyStatus } from '@/routes/autonomous/queue/data'
import { END, NO_TESTS, SOURCE_BY_ID, START, fmtSpend, fmtWhen, type AgentDef, type AgentWorkflow } from '../data'
import { Section } from '../Inspector'
import { actions } from '../store'
import {
  CASES,
  CASE_BY_ID,
  caseName,
  caseRef,
  endText,
  fingerprint,
  runCase,
  totals,
  verdict,
  type CaseRun,
  type Expect,
  type Hit,
  type HitTone,
  type Value,
} from './engine'

/* Test mode: the saved suite on the left, the picked case's result on the
 * right; the canvas between them shows the case's path. Runs are against the
 * draft and kept until the next one. */

const RUN_MS = 600

export type TestState = ReturnType<typeof useTests>

export function useTests(wf: AgentWorkflow, byId: Record<string, AgentDef>, nameOf: (id: string) => string) {
  const tests = wf.tests ?? NO_TESTS
  const print = fingerprint(wf.draft, byId)
  const [running, setRunning] = useState(false)
  const runOf = (caseId: string) => tests.lastRun?.runs.find((r) => r.caseId === caseId)
  const run = () => {
    setRunning(true)
    window.setTimeout(() => {
      const runs = tests.cases.map((c) => runCase(wf.draft, byId, CASE_BY_ID[c], nameOf))
      actions.saveRun(wf.id, print, runs)
      setRunning(false)
    }, RUN_MS)
  }
  return {
    tests,
    running,
    run,
    runOf,
    stale: !!tests.lastRun && tests.lastRun.fingerprint !== print,
  }
}

const VERDICT: Record<'pass' | 'fail' | 'none', { label: string; tone: Tone }> = {
  pass: { label: 'Pass', tone: 'success' },
  fail: { label: 'Fail', tone: 'danger' },
  none: { label: 'No baseline', tone: 'neutral' },
}

const HIT_TONE: Record<HitTone, Tone> = { info: 'info', warning: 'warning', danger: 'danger' }

function money(n: number | null) {
  return n === null ? '—' : fmtSpend(n)
}

function tokensText(n: number) {
  return n >= 1000 ? `${(n / 1000).toFixed(1)}K` : String(n)
}

// ---------------------------------------------------------------- rail

export function SuiteActions({ wfId, t }: { wfId: string; t: TestState }) {
  const free = CASES.filter((c) => !t.tests.cases.includes(c.id))
  return (
    <>
      <Menu
        label="Add case"
        align="right"
        items={free.map((c) => ({ key: c.id, label: caseName(c), meta: prettifyStatus(c.status) }))}
        onSelect={(id) => actions.addCase(wfId, id)}
        trigger={({ open, toggle }) => (
          <button
            type="button"
            aria-label="Add case"
            aria-haspopup="menu"
            aria-expanded={open}
            disabled={free.length === 0}
            onClick={toggle}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-btn-neutral bg-btn-neutral text-default transition-colors duration-base hover:bg-btn-neutral-hover focus-visible:outline-none focus-visible:shadow-focus disabled:cursor-not-allowed disabled:text-disabled"
          >
            <Plus aria-hidden className="h-3.5 w-3.5" />
          </button>
        )}
      />
      <Button
        size="sm"
        className="h-7"
        icon={<Play aria-hidden className="h-3.5 w-3.5" />}
        disabled={t.running || t.tests.cases.length === 0}
        aria-busy={t.running}
        onClick={t.run}
      >
        {t.running ? 'Running' : 'Run'}
      </Button>
    </>
  )
}

export function SuiteRail({
  wfId,
  t,
  selected,
  onSelect,
  nameOf,
}: {
  wfId: string
  t: TestState
  selected: string | null
  onSelect: (caseId: string) => void
  nameOf: (id: string) => string
}) {
  const last = t.tests.lastRun
  const results = last?.runs.map((r) => verdict(r, t.tests.baseline[r.caseId])) ?? []
  const passed = results.filter((v) => v === 'pass').length
  const failed = results.filter((v) => v === 'fail').length
  const cost = last?.runs.reduce<number | null>((n, r) => {
    const c = totals(r).cost
    return n === null || c === null ? null : n + c
  }, 0)

  return (
    <div className="flex flex-col">
      {last && (
        <div className="flex flex-col gap-2 border-b border-default px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs text-subtle">Last run {fmtWhen(last.at)}</span>
            {t.stale && <Badge tone="warning">Out of date</Badge>}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone="success">{passed} passed</Badge>
            {failed > 0 && <Badge tone="danger">{failed} failed</Badge>}
            <span className="ml-auto font-mono text-xs text-muted">{money(cost ?? null)}</span>
          </div>
          <Button
            size="sm"
            variant="text"
            className="-ml-3 self-start"
            disabled={t.stale}
            onClick={() => actions.approveBaseline(wfId)}
          >
            Approve as baseline
          </Button>
        </div>
      )}
      <ul className="flex flex-col">
        {t.tests.cases.map((id) => {
          const row = CASE_BY_ID[id]
          if (!row) return null
          const run = t.runOf(id)
          const v = run ? VERDICT[verdict(run, t.tests.baseline[id])] : null
          const on = selected === id
          return (
            <li
              key={id}
              className={cn(
                'group relative flex border-b border-subtle transition-colors duration-base',
                on ? 'bg-brand-50' : 'hover:bg-neutral-50',
              )}
            >
              <span aria-hidden className={cn('absolute bottom-0 left-0 top-0 w-1', on ? 'bg-brand-500' : 'bg-transparent')} />
              <button
                type="button"
                aria-pressed={on}
                onClick={() => onSelect(id)}
                className="flex min-w-0 flex-1 flex-col gap-1 py-2.5 pl-4 pr-2 text-left focus-visible:outline-none focus-visible:shadow-focus"
              >
                <span className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-sm font-medium text-default">{caseName(row)}</span>
                  {v && (
                    <Badge tone={v.tone} dot={v.tone === 'danger'}>
                      {v.label}
                    </Badge>
                  )}
                </span>
                <span className="truncate font-mono text-xs text-subtle">
                  {caseRef(row)} · {run ? endText(run.end, nameOf) : 'Not run'}
                </span>
              </button>
              <button
                type="button"
                aria-label={`Remove ${caseName(row)} from the suite`}
                onClick={() => actions.removeCase(wfId, id)}
                className="mr-2 mt-2 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted opacity-0 transition-opacity duration-base hover:bg-neutral-100 hover:text-default focus-visible:opacity-100 focus-visible:outline-none focus-visible:shadow-focus group-hover:opacity-100"
              >
                <X aria-hidden className="h-3.5 w-3.5" />
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

// -------------------------------------------------------------- result

function PathLine({
  path,
  endLabel,
  against,
  nameOf,
}: {
  path: string[]
  endLabel: string
  against?: string[]
  nameOf: (id: string) => string
}) {
  const nodes = path.filter((n) => n !== START && n !== END)
  // Where this path first leaves the one it is compared with.
  const split = against ? path.findIndex((n, i) => against[i] !== n) : -1
  return (
    <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm">
      {nodes.map((n, i) => {
        const off = split !== -1 && path.indexOf(n) >= split
        return (
          <Fragment key={`${n}-${i}`}>
            {i > 0 && <ArrowRight aria-hidden className="h-3 w-3 shrink-0 text-muted" />}
            <span className={off ? 'font-medium text-danger-fg' : 'text-default'}>{nameOf(n).replace(/ agent$/, '')}</span>
          </Fragment>
        )
      })}
      <ArrowRight aria-hidden className="h-3 w-3 shrink-0 text-muted" />
      <span className="font-medium text-default">{endLabel}</span>
    </span>
  )
}

function endLabelOf(key: string, nameOf: (id: string) => string) {
  if (key === 'end') return 'Completed'
  const [kind, at] = key.split(':')
  return kind === 'person' ? `Person at ${nameOf(at)}` : `Stopped at ${nameOf(at)}`
}

export function CaseResult({
  caseId,
  t,
  wf,
  nameOf,
}: {
  caseId: string
  t: TestState
  wf: AgentWorkflow
  nameOf: (id: string) => string
}) {
  const run = t.runOf(caseId)
  const expect: Expect | undefined = t.tests.baseline[caseId]
  const v = run ? verdict(run, expect) : null
  const hitOn = (h: Hit) => {
    const l = wf.draft.links.find((x) => x.id === h.on)
    return l ? `${nameOf(l.from)} to ${nameOf(l.to)}` : nameOf(h.on)
  }

  return (
    <>
      <Section title="Expected vs actual">
        {v && (
          <span className="self-start">
            <Badge tone={VERDICT[v].tone} dot={v === 'fail'}>
              {VERDICT[v].label}
            </Badge>
          </span>
        )}
        <dl className="flex flex-col gap-2.5">
          <Row label="Expected">
            {expect ? (
              <PathLine path={expect.path} endLabel={endLabelOf(expect.end, nameOf)} nameOf={nameOf} />
            ) : (
              <Muted>No baseline</Muted>
            )}
          </Row>
          <Row label="Actual">
            {run ? (
              <PathLine path={run.path} endLabel={endText(run.end, nameOf)} against={expect?.path} nameOf={nameOf} />
            ) : (
              <Muted>Not run</Muted>
            )}
          </Row>
        </dl>
        {run && t.stale && <Badge tone="warning">Out of date</Badge>}
      </Section>

      {run && (
        <>
          <Section title="Guardrails">
            {run.hits.length === 0 ? (
              <Muted>None fired</Muted>
            ) : (
              <ul className="flex flex-col gap-2.5">
                {run.hits.map((h, i) => (
                  <li key={i} className="flex flex-col gap-1">
                    <span className="flex items-center gap-2">
                      <Badge tone={HIT_TONE[h.tone]}>{h.rule}</Badge>
                      <span className="min-w-0 truncate text-xs text-muted">{hitOn(h)}</span>
                    </span>
                    <span className="text-sm text-default">{h.detail}</span>
                    <span className="text-xs text-muted">{h.then}</span>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="Cost, tokens, time">
            <CostTable run={run} byName={nameOf} />
          </Section>

          <Section title="Trace">
            <Trace run={run} nameOf={nameOf} />
          </Section>
        </>
      )}
    </>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-xs text-muted">{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

const Muted = ({ children }: { children: ReactNode }) => <span className="text-sm text-muted">{children}</span>

function CostTable({ run, byName }: { run: CaseRun; byName: (id: string) => string }) {
  const tot = totals(run)
  const cell = 'py-1.5 text-right font-mono text-xs'
  return (
    <table className="w-full border-collapse">
      <thead>
        <tr className="border-b border-subtle text-xs text-muted">
          <th className="py-1.5 text-left font-medium">Agent</th>
          <th className="py-1.5 text-right font-medium">Tokens</th>
          <th className="py-1.5 text-right font-medium">Cost</th>
          <th className="py-1.5 text-right font-medium">Time</th>
        </tr>
      </thead>
      <tbody>
        {run.steps.map((s, i) => (
          <tr key={i} className="border-b border-subtle">
            <td className="max-w-[120px] truncate py-1.5 text-sm text-default">{byName(s.agentId)}</td>
            <td className={cn(cell, 'text-default')}>{tokensText(s.tokens)}</td>
            <td className={cn(cell, 'text-default')}>{money(s.cost)}</td>
            <td className={cn(cell, 'text-default')}>{s.minutes} min</td>
          </tr>
        ))}
        <tr>
          <td className="py-1.5 text-sm font-semibold text-default">Total</td>
          <td className={cn(cell, 'font-semibold text-default')}>{tokensText(tot.tokens)}</td>
          <td className={cn(cell, 'font-semibold text-default')}>{money(tot.cost)}</td>
          <td className={cn(cell, 'font-semibold text-default')}>{tot.minutes} min</td>
        </tr>
      </tbody>
    </table>
  )
}

function Trace({ run, nameOf }: { run: CaseRun; nameOf: (id: string) => string }) {
  const [open, setOpen] = useState<number | null>(null)
  return (
    <ul className="flex flex-col rounded-md border border-default">
      {run.steps.map((s, i) => {
        const on = open === i
        const Icon = on ? ChevronDown : ChevronRight
        return (
          <li key={i} className="border-b border-subtle last:border-0">
            <button
              type="button"
              aria-expanded={on}
              onClick={() => setOpen(on ? null : i)}
              className="flex w-full items-center gap-2 px-3 py-2 text-left transition-colors duration-base hover:bg-neutral-50 focus-visible:outline-none focus-visible:shadow-focus"
            >
              <Icon aria-hidden className="h-3.5 w-3.5 shrink-0 text-muted" />
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-default">{nameOf(s.agentId)}</span>
              <span className="font-mono text-xs text-muted">{s.tools.length} calls</span>
            </button>
            {on && (
              <div className="flex flex-col gap-3 px-3 pb-3">
                <Fields title="Input" values={s.input} />
                <Fields title="Output" values={s.output} />
                <div className="flex flex-col gap-1">
                  <h5 className="text-xs font-medium text-muted">Tool calls</h5>
                  {s.tools.length === 0 ? (
                    <Muted>None</Muted>
                  ) : (
                    <ul className="flex flex-col gap-1">
                      {s.tools.map((tc, j) => (
                        <li key={j} className="flex items-center gap-2 text-sm text-default">
                          <span className="min-w-0 flex-1 truncate">{SOURCE_BY_ID[tc.source]?.label ?? tc.source}</span>
                          {tc.attempts > 1 && <span className="font-mono text-xs text-muted">{tc.attempts} tries</span>}
                          <Badge tone={tc.ok ? 'success' : 'danger'}>{tc.ok ? 'OK' : 'Failed'}</Badge>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

function show(v: Value) {
  if (v === null || v === undefined || v === '') return 'null'
  if (typeof v === 'boolean') return v ? 'true' : 'false'
  return String(v)
}

function Fields({ title, values }: { title: string; values: Record<string, Value> }) {
  const entries = Object.entries(values)
  return (
    <div className="flex flex-col gap-1">
      <h5 className="text-xs font-medium text-muted">{title}</h5>
      {entries.length === 0 ? (
        <Muted>Nothing</Muted>
      ) : (
        <dl className="grid grid-cols-[minmax(0,120px)_minmax(0,1fr)] gap-x-3 gap-y-0.5 rounded-md bg-surface-sunken px-2.5 py-2 font-mono text-xs">
          {entries.map(([k, v]) => (
            <Fragment key={k}>
              <dt className="truncate text-muted">{k}</dt>
              <dd className={cn('truncate', v === null ? 'text-subtle' : 'text-default')}>{show(v)}</dd>
            </Fragment>
          ))}
        </dl>
      )}
    </div>
  )
}
