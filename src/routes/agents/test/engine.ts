import { MODEL_BY_ID } from '@/routes/harness/data'
import { ROWS, prettifyStatus, type QueueRow } from '@/routes/autonomous/queue/data'
import { END, START, SOURCE_BY_ID, fmtSpend, fmtTokens, type AgentDef, type Fallback, type Link, type WorkflowDoc } from '../data'

/**
 * The test run: a simulated pass of one queue case through a workflow draft.
 *
 * Nothing calls a model. Every number is derived from the case's queue row
 * and the agent's definition, never from a clock or a random draw, so the
 * same case on the same draft always lands the same way and a result only
 * moves when the workflow or an agent's definition does. That is what makes
 * a saved baseline worth comparing against.
 *
 * What each agent writes is keyed off its role (intake, documents, risk,
 * pricing, decision); an agent with any other role writes a confidence only.
 */

export type Value = string | number | boolean | null

export type ToolCall = { source: string; ok: boolean; attempts: number }

export type HitTone = 'info' | 'warning' | 'danger'

export type Hit = {
  /** The agent or link it fired on. */
  on: string
  rule: string
  detail: string
  then: string
  tone: HitTone
}

export type Step = {
  agentId: string
  input: Record<string, Value>
  output: Record<string, Value>
  tools: ToolCall[]
  tokens: number
  /** Null when the model has no list rate (partner or self-hosted). */
  cost: number | null
  minutes: number
}

export type EndState = { kind: 'end' } | { kind: 'person'; at: string } | { kind: 'stop'; at: string }

export type CaseRun = {
  caseId: string
  /** Node ids in the order the case touched them, Start first. */
  path: string[]
  links: string[]
  steps: Step[]
  hits: Hit[]
  end: EndState
}

// --------------------------------------------------------------- cases

export const CASES: QueueRow[] = ROWS

export const CASE_BY_ID: Record<string, QueueRow> = Object.fromEntries(CASES.map((r) => [r.id, r]))

export const caseName = (r: QueueRow) => r.clientName ?? `Pending execution ${r.id}`
export const caseRef = (r: QueueRow) => r.quotationNo?.split('-').slice(-2, -1)[0] ?? prettifyStatus(r.status)

// ------------------------------------------------------------- helpers

function hash(s: string) {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
  return Math.abs(h)
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n))

type Kind = 'intake' | 'documents' | 'risk' | 'pricing' | 'decision' | 'other'

function kindOf(a: AgentDef): Kind {
  const r = `${a.role} ${a.name}`.toLowerCase()
  if (r.includes('intake')) return 'intake'
  if (r.includes('document')) return 'documents'
  if (r.includes('risk')) return 'risk'
  if (r.includes('pric')) return 'pricing'
  if (r.includes('decision')) return 'decision'
  return 'other'
}

/** How the model shifts confidence and token use. */
function modelBias(modelId: string): { conf: number; tokens: number } {
  const api = MODEL_BY_ID[modelId]?.apiId.toLowerCase() ?? ''
  if (api.includes('opus') || api.includes('reasoning')) return { conf: 5, tokens: 1.25 }
  if (api.includes('sonnet')) return { conf: 2, tokens: 1 }
  if (api.includes('haiku')) return { conf: -3, tokens: 0.8 }
  return { conf: -6, tokens: 1.1 }
}

function costOf(modelId: string, tokens: number): number | null {
  const rate = MODEL_BY_ID[modelId]?.rate
  if (!rate || rate.kind !== 'list') return null
  const input = tokens * 0.8
  const output = tokens * 0.2
  return (input * rate.input + output * rate.output) / 1_000_000
}

const PII_KEYS: Record<string, string> = {
  pan: 'PAN',
  aadhaar: 'Aadhaar',
  phone: 'Phone',
  email: 'Email',
  bank_account: 'Bank account',
}

function mask(v: Value) {
  const s = String(v ?? '')
  return s.length <= 4 ? '••••' : '•'.repeat(s.length - 4) + s.slice(-4)
}

/** The proposer's own data the case arrives with. */
function caseFields(r: QueueRow): Record<string, Value> {
  const h = hash(r.id)
  return {
    quotation_no: r.quotationNo,
    client: r.clientName,
    segment: r.segment,
    plan: r.plan,
    sum_insured: r.sumInsured,
    phone: r.clientPhone || null,
    pan: r.clientName ? `ABCPK${String(1000 + (h % 9000))}F` : null,
    aadhaar: r.clientName ? `${4000 + (h % 5000)} ${1000 + ((h >> 3) % 9000)} ${1000 + ((h >> 5) % 9000)}` : null,
  }
}

const DECISION: Record<string, string> = {
  rejected: 'Reject',
  counter_offered: 'Counter offer',
  negotiated: 'Counter offer',
  partial_accepted: 'Refer',
}

/** What an agent writes for a case, before any guardrail looks at it. */
function outputOf(a: AgentDef, r: QueueRow, kind: Kind): Record<string, Value> {
  const h = hash(r.id + a.id)
  const group = r.segment === 'group'
  const conf =
    74 + (h % 25) + modelBias(a.modelId).conf - (r.status === 'info_required' ? 10 : 0) - (r.referred ? 5 : 0) - (group ? 3 : 0)
  const confidence = clamp(conf, 40, 99)

  switch (kind) {
    case 'intake':
      return {
        proposer_id: r.clientName && r.status !== 'info_required' ? `CKYC-${10_000_000 + (hash(r.id) % 89_999_999)}` : null,
        plan: r.plan,
        confidence,
      }
    case 'documents':
      return {
        documents_complete: r.clientName !== null && r.status !== 'info_required',
        pages_read: r.clientName ? 6 + (h % 30) + (group ? 40 : 0) : 0,
        confidence,
      }
    case 'risk': {
      const base = 20 + (hash(r.id) % 40)
      const score =
        base +
        (r.status === 'rejected' ? 40 : 0) +
        (r.status === 'partial_accepted' ? 25 : 0) +
        (r.referred ? 15 : 0) +
        (r.plan?.startsWith('Senior') ? 10 : 0) +
        (group ? 5 : 0)
      return { risk_score: clamp(score, 0, 100), confidence }
    }
    case 'pricing':
      return { premium: r.premium || null, loading_pct: r.status === 'partial_accepted' ? 15 : r.referred ? 10 : 0, confidence }
    case 'decision':
      return { decision: DECISION[r.status] ?? 'Accept', confidence }
    default:
      return { confidence }
  }
}

/** The action an agent reaches for once it has decided. */
const ACTION_FOR: Partial<Record<Kind, (out: Record<string, Value>) => string>> = {
  intake: () => 'ac-update-case',
  documents: (o) => (o.documents_complete ? 'ac-update-case' : 'ac-request-docs'),
  pricing: () => 'ac-create-quote',
  decision: (o) => (o.decision === 'Accept' ? 'ac-issue-policy' : o.decision === 'Refer' ? 'ac-refer' : 'ac-send-email'),
}

const present = (v: Value) => v !== null && v !== undefined && v !== ''

function compare(left: Value, op: string, right: string): boolean {
  if (!present(left)) return false
  const ln = Number(left)
  const rn = Number(right)
  const numeric = !Number.isNaN(ln) && !Number.isNaN(rn) && right.trim() !== ''
  switch (op) {
    case '=':
      return numeric ? ln === rn : String(left).toLowerCase() === right.toLowerCase()
    case '≠':
      return numeric ? ln !== rn : String(left).toLowerCase() !== right.toLowerCase()
    case '>':
      return numeric && ln > rn
    case '≥':
      return numeric && ln >= rn
    case '<':
      return numeric && ln < rn
    case '≤':
      return numeric && ln <= rn
    case 'contains':
      return String(left).toLowerCase().includes(right.toLowerCase())
    default:
      return false
  }
}

// ----------------------------------------------------------------- run

const MAX_VISITS = 2

export function runCase(
  doc: WorkflowDoc,
  agents: Record<string, AgentDef>,
  row: QueueRow,
  nameOf: (id: string) => string,
): CaseRun {
  const path: string[] = [START]
  const links: string[] = []
  const steps: Step[] = []
  const hits: Hit[] = []
  const ctx: Record<string, Value> = caseFields(row)
  const visits: Record<string, number> = {}

  const outOf = (id: string) => doc.links.filter((l) => l.from === id)
  const finish = (end: EndState): CaseRun => ({ caseId: row.id, path, links, steps, hits, end })
  const fallbackTo = (f: Fallback, at: string): EndState | string =>
    f.kind === 'person' ? { kind: 'person', at } : f.kind === 'stop' ? { kind: 'stop', at } : f.agentId
  const fallbackText = (f: Fallback) =>
    f.kind === 'person' ? 'Handed to a person' : f.kind === 'stop' ? 'Task stopped' : `Sent to ${nameOf(f.agentId)}`

  const first = outOf(START)[0]
  if (!first) return finish({ kind: 'stop', at: START })
  links.push(first.id)
  let at = first.to

  for (let guard = 0; guard < 24; guard++) {
    if (at === END) {
      path.push(END)
      return finish({ kind: 'end' })
    }
    const a = agents[at]
    if (!a) return finish({ kind: 'stop', at })
    path.push(at)
    visits[at] = (visits[at] ?? 0) + 1
    if (visits[at] > MAX_VISITS) {
      hits.push({ on: at, rule: 'Loop', detail: `Reached ${a.name} a third time`, then: 'Task stopped', tone: 'danger' })
      return finish({ kind: 'stop', at })
    }

    // ---- the agent's own work
    const kind = kindOf(a)
    const g = a.guard
    const h = hash(row.id + a.id)
    const input: Record<string, Value> = {}
    for (const [k, v] of Object.entries(ctx))
      input[k] = PII_KEYS[k] && g.maskPii.includes(PII_KEYS[k] as never) && present(v) ? mask(v) : v
    const masked = Object.keys(ctx).filter((k) => PII_KEYS[k] && g.maskPii.includes(PII_KEYS[k] as never) && present(ctx[k]))

    const reads = a.sources.filter((s) => SOURCE_BY_ID[s] && SOURCE_BY_ID[s].kind !== 'action')
    const tools: ToolCall[] = []
    let toolFailed = false
    reads.slice(0, 4).forEach((s, i) => {
      // A pending execution's first call fails: every time when the run
      // failed, once when it was paused.
      const failsFor = i !== 0 ? 0 : row.status === 'failed' ? Infinity : row.status === 'paused' ? 1 : 0
      const attempts = Math.min(failsFor, g.retries) + 1
      const ok = failsFor < attempts
      tools.push({ source: s, ok, attempts })
      if (!ok) toolFailed = true
    })

    const output = toolFailed ? {} : outputOf(a, row, kind)
    const retriesUsed = tools.reduce((n, t) => n + t.attempts - 1, 0)
    const bias = modelBias(a.modelId)
    const tokens = Math.round(
      (8_000 + reads.length * 5_000 + (row.segment === 'group' ? 12_000 : 0) + (h % 6_000) + retriesUsed * 3_000) * bias.tokens,
    )
    const cost = costOf(a.modelId, tokens)
    const minutes = 2 + (h % 6) + reads.length + (row.segment === 'group' ? 3 : 0) + retriesUsed * 2

    // The action it reaches for, if any: blocked, granted or simply absent.
    const want = ACTION_FOR[kind]?.(output)
    if (want && !toolFailed) {
      if (g.blockedActions.includes(want)) {
        hits.push({ on: at, rule: 'Blocked action', detail: SOURCE_BY_ID[want].label, then: 'Action skipped', tone: 'warning' })
      } else if (a.sources.includes(want)) {
        tools.push({ source: want, ok: true, attempts: 1 })
      }
    }

    steps.push({ agentId: at, input, output, tools, tokens, cost, minutes })
    for (const [k, v] of Object.entries(output)) ctx[k] = v

    if (masked.length)
      hits.push({ on: at, rule: 'Masked', detail: masked.map((k) => PII_KEYS[k]).join(', '), then: 'Sent masked', tone: 'info' })
    if (retriesUsed && !toolFailed)
      hits.push({
        on: at,
        rule: 'Retried',
        detail: `Tool call recovered after ${retriesUsed} ${retriesUsed === 1 ? 'retry' : 'retries'}`,
        then: 'Continued',
        tone: 'info',
      })

    // ---- the agent's guardrails, in the order they would bite
    if (toolFailed) {
      const t = tools.find((x) => !x.ok)!
      hits.push({
        on: at,
        rule: 'Tool failure',
        detail: `${SOURCE_BY_ID[t.source].label} failed ${t.attempts} ${t.attempts === 1 ? 'time' : 'times'}`,
        then: 'Handed to a person',
        tone: 'danger',
      })
      return finish({ kind: 'person', at })
    }
    if (minutes > g.timeoutMin) {
      hits.push({
        on: at,
        rule: 'Timeout',
        detail: `${minutes} min, limit ${g.timeoutMin} min`,
        then: 'Handed to a person',
        tone: 'danger',
      })
      return finish({ kind: 'person', at })
    }
    if (g.maxTokens !== null && tokens > g.maxTokens) {
      hits.push({
        on: at,
        rule: 'Token cap',
        detail: `${fmtTokens(Math.round(tokens / 1000) * 1000)} used, cap ${fmtTokens(g.maxTokens)}`,
        then: 'Task stopped',
        tone: 'danger',
      })
      return finish({ kind: 'stop', at })
    }
    if (g.maxSpend !== null && cost !== null && cost > g.maxSpend) {
      hits.push({
        on: at,
        rule: 'Spend cap',
        detail: `${fmtSpend(cost)} spent, cap ${fmtSpend(g.maxSpend)}`,
        then: 'Task stopped',
        tone: 'danger',
      })
      return finish({ kind: 'stop', at })
    }
    const conf = output.confidence as number
    if (g.minConfidence !== null && conf < g.minConfidence) {
      hits.push({
        on: at,
        rule: 'Low confidence',
        detail: `${conf}%, minimum ${g.minConfidence}%`,
        then: 'Handed to a person',
        tone: 'warning',
      })
      return finish({ kind: 'person', at })
    }
    if (g.humanApproval)
      hits.push({ on: at, rule: 'Approval', detail: 'Output held for a person', then: 'Approved in test', tone: 'info' })

    // ---- the way out
    const out = outOf(at)
    if (out.length === 0) {
      hits.push({ on: at, rule: 'Empty', detail: `${a.name} has no outgoing link`, then: 'Task stopped', tone: 'danger' })
      return finish({ kind: 'stop', at })
    }
    const taken = out.find((l) => !l.condition || compare(ctx[l.condition.field], l.condition.op, l.condition.value))
    let next: Link
    if (!taken) {
      const l = out[0]
      const c = l.condition!
      hits.push({
        on: l.id,
        rule: 'Condition failed',
        detail: `${c.field} ${c.op} ${c.value}, was ${present(ctx[c.field]) ? ctx[c.field] : 'missing'}`,
        then: fallbackText(l.fallback),
        tone: 'warning',
      })
      const f = fallbackTo(l.fallback, at)
      if (typeof f !== 'string') return finish(f)
      at = f
      continue
    } else {
      next = taken
    }

    const ch = next.check
    const missing = ch.requiredFields.filter((f) => !present(ctx[f]))
    const schemaBad = ch.schemaValid && Object.values(output).some((v) => !present(v))
    const lowConf = ch.minConfidence !== null && conf < ch.minConfidence
    const reason = missing.length
      ? `Missing ${missing.join(', ')}`
      : schemaBad
        ? 'Output does not match its schema'
        : lowConf
          ? `Confidence ${conf}%, minimum ${ch.minConfidence}%`
          : null
    if (reason) {
      hits.push({ on: next.id, rule: 'Output check failed', detail: reason, then: fallbackText(next.fallback), tone: 'warning' })
      const f = fallbackTo(next.fallback, at)
      if (typeof f !== 'string') return finish(f)
      at = f
      continue
    }

    links.push(next.id)
    at = next.to
  }
  return finish({ kind: 'stop', at })
}

// ------------------------------------------------------------- reading

export const endKey = (e: EndState) => (e.kind === 'end' ? 'end' : `${e.kind}:${e.at}`)

export function endText(e: EndState, nameOf: (id: string) => string) {
  if (e.kind === 'end') return 'Completed'
  if (e.kind === 'person') return `Person at ${nameOf(e.at)}`
  return `Stopped at ${nameOf(e.at)}`
}

export const totals = (r: CaseRun) => ({
  tokens: r.steps.reduce((n, s) => n + s.tokens, 0),
  cost: r.steps.some((s) => s.cost === null) ? null : r.steps.reduce((n, s) => n + (s.cost ?? 0), 0),
  minutes: r.steps.reduce((n, s) => n + s.minutes, 0),
})

/** What a baseline keeps of a case: where it went and how it ended. */
export type Expect = { path: string[]; end: string }

export const expectOf = (r: CaseRun): Expect => ({ path: r.path, end: endKey(r.end) })

export function verdict(r: CaseRun, e: Expect | undefined): 'pass' | 'fail' | 'none' {
  if (!e) return 'none'
  return endKey(r.end) === e.end && r.path.join('>') === e.path.join('>') ? 'pass' : 'fail'
}

/** Changes whenever the draft or any agent on it does. */
export function fingerprint(doc: WorkflowDoc, agents: Record<string, AgentDef>) {
  const used = doc.nodes.map((n) => agents[n.id]).filter(Boolean)
  return String(hash(JSON.stringify({ links: doc.links, nodes: doc.nodes.map((n) => n.id), used })))
}
