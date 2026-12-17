import { Bot, Cog, Database, Workflow, Zap, type LucideIcon } from 'lucide-react'
import type { Tone } from '@/components/ui/Badge'
import { CATALOG, CONNECTORS, STATUS } from '@/routes/harness/connectors/data'
import { MODELS, PROVIDER_BY_ID } from '@/routes/harness/data'
import type { CaseRun, Expect } from './test/engine'

/**
 * Agents and the workflows that chain them.
 *
 * An agent definition is the unit of work: a role and task, how many parallel
 * copies run and how many tasks each copy holds at once, the model it calls,
 * the sources it may reach and its own guardrails. A workflow places agents on
 * a canvas and links one agent's output to the next; each link carries its own
 * guardrail (a condition, an output check, and a fallback when either fails).
 *
 * Independent of `/autonomous/settings`: the five underwriting agents seed
 * this store too, but the two are not linked.
 */

// ------------------------------------------------------------- sources

export type SourceKind = 'database' | 'pipeline' | 'workflow' | 'action'

export const SOURCE_KINDS: { id: SourceKind; label: string; icon: LucideIcon }[] = [
  { id: 'database', label: 'Databases', icon: Database },
  { id: 'pipeline', label: 'Pipelines', icon: Cog },
  { id: 'workflow', label: 'Workflows', icon: Workflow },
  { id: 'action', label: 'Actions', icon: Zap },
]

export type Source = {
  id: string
  kind: SourceKind
  label: string
  /** The connector it is reached through (Harness, Connectors). */
  via: string
}

export const SOURCES: Source[] = [
  { id: 'db-policies', kind: 'database', label: 'Policies', via: 'policy-admin' },
  { id: 'db-quotations', kind: 'database', label: 'Quotations', via: 'policy-admin' },
  { id: 'db-claims', kind: 'database', label: 'Claims history', via: 'claims' },
  { id: 'db-contacts', kind: 'database', label: 'Contacts and KYC records', via: 'ckyc' },
  { id: 'db-documents', kind: 'database', label: 'Case documents', via: 'documents' },
  { id: 'db-crm', kind: 'database', label: 'Accounts and opportunities', via: 'salesforce' },

  { id: 'pl-email-intake', kind: 'pipeline', label: 'Inbox triage', via: 'email' },
  { id: 'pl-extraction', kind: 'pipeline', label: 'Proposal extraction', via: 'documents' },
  { id: 'pl-ckyc', kind: 'pipeline', label: 'CKYC verification', via: 'ckyc' },
  { id: 'pl-rc', kind: 'pipeline', label: 'Vehicle RC lookup', via: 'surepass' },
  { id: 'pl-digilocker', kind: 'pipeline', label: 'DigiLocker document fetch', via: 'digilocker' },

  { id: 'wf-health-quotation', kind: 'workflow', label: 'Health Quotation', via: 'policy-admin' },
  { id: 'wf-motor-quotation', kind: 'workflow', label: 'Motor Quotation', via: 'policy-admin' },
  { id: 'wf-group-health-quotation', kind: 'workflow', label: 'Group Health Quotation', via: 'policy-admin' },
  { id: 'wf-health-policy', kind: 'workflow', label: 'Health Policy', via: 'policy-admin' },
  { id: 'wf-motor-policy', kind: 'workflow', label: 'Motor Policy', via: 'policy-admin' },
  { id: 'wf-group-health-endorsement', kind: 'workflow', label: 'Group Health Endorsement', via: 'policy-admin' },

  { id: 'ac-update-case', kind: 'action', label: 'Update case status', via: 'policy-admin' },
  { id: 'ac-create-quote', kind: 'action', label: 'Create quotation', via: 'policy-admin' },
  { id: 'ac-refer', kind: 'action', label: 'Refer to senior underwriter', via: 'policy-admin' },
  { id: 'ac-issue-policy', kind: 'action', label: 'Issue policy', via: 'policy-admin' },
  { id: 'ac-request-docs', kind: 'action', label: 'Request documents from proposer', via: 'email' },
  { id: 'ac-send-email', kind: 'action', label: 'Send email', via: 'email' },
  { id: 'ac-payment-link', kind: 'action', label: 'Send payment link', via: 'razorpay' },
  { id: 'ac-slack', kind: 'action', label: 'Post to Slack channel', via: 'slack' },
]

export const SOURCE_BY_ID: Record<string, Source> = Object.fromEntries(SOURCES.map((s) => [s.id, s]))
export const ACTIONS = SOURCES.filter((s) => s.kind === 'action')

export type Via = { label: string; icon: LucideIcon; tone: Tone; status: { label: string; tone: Tone } | null }

/** The connector behind a source. Catalogue connectors have never been set up. */
export function viaOf(id: string): Via {
  const c = CONNECTORS.find((x) => x.id === id)
  if (c) return { label: c.label, icon: c.icon, tone: c.tone, status: c.status === 'connected' ? null : STATUS[c.status] }
  const k = CATALOG.find((x) => x.id === id)
  if (k) return { label: k.label, icon: k.icon, tone: k.tone, status: STATUS.unconfigured }
  return { label: id, icon: Bot, tone: 'neutral', status: STATUS.unconfigured }
}

// -------------------------------------------------------------- models

/** Enabled models on connected providers (the tenant's own accounts), and
 *  only ones that can call tools: an agent that cannot reach a source is not one. */
export const PICKABLE_MODELS = MODELS.filter(
  (m) => m.enabled && m.caps.includes('Tools') && PROVIDER_BY_ID[m.providerId]?.status === 'connected',
)

export const modelName = (id: string) => MODELS.find((m) => m.id === id)?.name ?? 'No model'

// ---------------------------------------------------------- guardrails

export const PII_FIELDS = ['PAN', 'Aadhaar', 'Phone', 'Email', 'Bank account'] as const
export type PiiField = (typeof PII_FIELDS)[number]

export const RETRY_OPTIONS = [0, 1, 2, 3] as const
export const TIMEOUT_OPTIONS = [10, 15, 30, 60] as const
export const TOKEN_OPTIONS = [null, 50_000, 100_000, 200_000, 500_000] as const
export const SPEND_OPTIONS = [null, 0.5, 1, 2, 5] as const
export const CONFIDENCE_OPTIONS = [null, 60, 70, 80, 90] as const
export const MAX_COPIES = 10
export const MAX_AT_ONCE = 10

export const fmtTokens = (n: number | null) => (n === null ? 'No cap' : `${n / 1000}K`)
export const fmtSpend = (n: number | null) => (n === null ? 'No cap' : `$${n.toFixed(2)}`)
export const fmtConfidence = (n: number | null) => (n === null ? 'Off' : `${n}%`)

export type AgentGuard = {
  /** A person approves the output before it is handed on. */
  humanApproval: boolean
  /** Retries on a failed tool call before the task goes to a person. */
  retries: number
  timeoutMin: number
  maxTokens: number | null
  /** US dollars per task, on the tenant's own provider bill. */
  maxSpend: number | null
  /** Below this, the task goes to a person instead of moving on. */
  minConfidence: number | null
  /** Actions the agent may never take, whatever a source exposes. */
  blockedActions: string[]
  /** Masked before anything reaches the model. */
  maskPii: PiiField[]
}

export type AgentDef = {
  id: string
  name: string
  role: string
  task: string
  modelId: string
  /** Identical copies running side by side. */
  copies: number
  /** Tasks each copy holds at once. */
  atOnce: number
  sources: string[]
  guard: AgentGuard
}

export const capacityOf = (a: AgentDef) => a.copies * a.atOnce

const guard = (g: Partial<AgentGuard>): AgentGuard => ({
  humanApproval: false,
  retries: 2,
  timeoutMin: 30,
  maxTokens: null,
  maxSpend: null,
  minConfidence: null,
  blockedActions: [],
  maskPii: [],
  ...g,
})

export const SEED_AGENTS: AgentDef[] = [
  {
    id: 'intake',
    name: 'Intake agent',
    role: 'Intake',
    task: 'Read the proposal or RFQ, match the proposer to their CKYC record and open the case file.',
    modelId: 'm-haiku-45',
    copies: 1,
    atOnce: 3,
    sources: ['db-contacts', 'pl-email-intake', 'pl-ckyc', 'ac-update-case'],
    guard: guard({ maxTokens: 100_000, maxSpend: 0.5, blockedActions: ['ac-issue-policy'], maskPii: ['Aadhaar'] }),
  },
  {
    id: 'documents',
    name: 'Documents agent',
    role: 'Documents',
    task: 'Extract every document in the case file. Flag anything missing or unreadable rather than guessing.',
    modelId: 'm-haiku-45',
    copies: 2,
    atOnce: 2,
    sources: ['db-documents', 'pl-extraction', 'pl-digilocker', 'ac-request-docs'],
    guard: guard({ maxTokens: 200_000, maxSpend: 1, minConfidence: 80, blockedActions: ['ac-issue-policy'], maskPii: ['Aadhaar', 'Bank account'] }),
  },
  {
    id: 'risk',
    name: 'Risk agent',
    role: 'Risk',
    task: 'Score the case against the underwriting appetite. Cite the declaration or claim behind every adverse finding.',
    modelId: 'm-opus-5',
    copies: 1,
    atOnce: 4,
    sources: ['db-claims', 'db-policies', 'pl-rc'],
    guard: guard({ maxTokens: 200_000, maxSpend: 2, minConfidence: 70, blockedActions: ['ac-issue-policy'], maskPii: ['PAN', 'Aadhaar'] }),
  },
  {
    id: 'pricing',
    name: 'Pricing agent',
    role: 'Pricing',
    task: 'Price from the rate table for the plan. Apply loadings only for declared conditions.',
    modelId: 'm-sonnet-5',
    copies: 1,
    atOnce: 4,
    sources: ['db-quotations', 'wf-health-quotation', 'wf-group-health-quotation', 'ac-create-quote'],
    guard: guard({ maxTokens: 100_000, maxSpend: 1, blockedActions: ['ac-issue-policy'] }),
  },
  {
    id: 'decision',
    name: 'Decision agent',
    role: 'Decision',
    task: 'Decide within delegated authority. Refer anything above the auto-approve limit to a senior underwriter.',
    modelId: 'm-opus-5',
    copies: 1,
    atOnce: 4,
    sources: ['db-quotations', 'ac-update-case', 'ac-refer', 'ac-send-email'],
    guard: guard({ humanApproval: true, maxSpend: 2, minConfidence: 80, blockedActions: ['ac-issue-policy', 'ac-payment-link'] }),
  },
]

export function newAgent(id: string, n: number): AgentDef {
  return {
    id,
    name: `New agent ${n}`,
    role: '',
    task: '',
    modelId: PICKABLE_MODELS[0]?.id ?? '',
    copies: 1,
    atOnce: 1,
    sources: [],
    guard: guard({}),
  }
}

// ------------------------------------------------------------ workflows

export const START = 'start'
export const END = 'end'

export const OPS = ['=', '≠', '>', '≥', '<', '≤', 'contains'] as const
export type Op = (typeof OPS)[number]

export type Condition = { field: string; op: Op; value: string }

export type OutputCheck = {
  /** Fields A's output must carry. */
  requiredFields: string[]
  schemaValid: boolean
  minConfidence: number | null
}

export type Fallback = { kind: 'person' } | { kind: 'stop' } | { kind: 'agent'; agentId: string }

export type Link = {
  id: string
  from: string
  to: string
  /** Null: always hands off. */
  condition: Condition | null
  check: OutputCheck
  /** Where the task goes when the condition or the check fails. */
  fallback: Fallback
}

/** A node id is the agent's id, or START / END. */
export type Placed = { id: string; x: number; y: number }

export type WorkflowDoc = { nodes: Placed[]; links: Link[] }

/** The workflow's saved test suite, run against the draft. */
export type WorkflowTests = {
  /** Queue case ids, in the order they were added. */
  cases: string[]
  /** The approved run each case is held to. */
  baseline: Record<string, Expect>
  baselineAt: string | null
  /** Kept until the next run. `fingerprint` says what it ran against. */
  lastRun: { at: string; fingerprint: string; runs: CaseRun[] } | null
}

export type AgentWorkflow = {
  id: string
  name: string
  draft: WorkflowDoc
  /** Null until first published. */
  published: WorkflowDoc | null
  updatedAt: string
  /** Missing on workflows saved before testing existed. */
  tests?: WorkflowTests
}

export const NO_TESTS: WorkflowTests = { cases: [], baseline: {}, baselineAt: null, lastRun: null }

export const NO_CHECK: OutputCheck = { requiredFields: [], schemaValid: false, minConfidence: null }

export const hasCheck = (c: OutputCheck) => c.requiredFields.length > 0 || c.schemaValid || c.minConfidence !== null

export const conditionText = (c: Condition) => `${c.field || 'field'} ${c.op} ${c.value || 'value'}`

export function blankDoc(): WorkflowDoc {
  return {
    nodes: [
      { id: START, x: 0, y: 0 },
      { id: END, x: 0, y: 400 },
    ],
    links: [],
  }
}

export function newLink(from: string, to: string): Link {
  return { id: `${from}--${to}`, from, to, condition: null, check: NO_CHECK, fallback: { kind: 'person' } }
}

/* Top to bottom: agents 232 wide at x 0, the terminals centred on them, a
   72px gap between rows so a link's badges sit clear of both cards. */
const ROW = 156
const UW_DOC: WorkflowDoc = {
  nodes: [
    { id: START, x: 72, y: 22 },
    { id: 'intake', x: 0, y: 134 },
    { id: 'documents', x: 0, y: 134 + ROW },
    { id: 'risk', x: 0, y: 134 + ROW * 2 },
    { id: 'pricing', x: 0, y: 134 + ROW * 3 },
    { id: 'decision', x: 0, y: 134 + ROW * 4 },
    { id: END, x: 76, y: 134 + ROW * 5 },
  ],
  links: [
    newLink(START, 'intake'),
    { ...newLink('intake', 'documents'), check: { requiredFields: ['proposer_id', 'plan'], schemaValid: true, minConfidence: null } },
    { ...newLink('documents', 'risk'), check: { requiredFields: [], schemaValid: true, minConfidence: 80 } },
    { ...newLink('risk', 'pricing'), condition: { field: 'risk_score', op: '≤', value: '70' } },
    { ...newLink('pricing', 'decision'), check: { requiredFields: ['premium'], schemaValid: true, minConfidence: null } },
    newLink('decision', END),
  ],
}

export const SEED_WORKFLOWS: AgentWorkflow[] = [
  { id: 'underwriting', name: 'Underwriting', draft: UW_DOC, published: UW_DOC, updatedAt: '2026-12-17T09:30:00' },
]

export type WorkflowStatus = { label: string; tone: Tone }

export function statusOf(w: AgentWorkflow): WorkflowStatus {
  if (!w.published) return { label: 'Draft', tone: 'neutral' }
  if (JSON.stringify(w.published) !== JSON.stringify(w.draft)) return { label: 'Unpublished changes', tone: 'warning' }
  return { label: 'Published', tone: 'success' }
}

export const fmtWhen = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
