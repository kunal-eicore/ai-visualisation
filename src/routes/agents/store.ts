import { useSyncExternalStore } from 'react'
import { CASE_BY_ID, expectOf, runCase, type CaseRun } from './test/engine'
import {
  END,
  NO_TESTS,
  SEED_AGENTS,
  SEED_WORKFLOWS,
  START,
  blankDoc,
  newAgent,
  type AgentDef,
  type AgentWorkflow,
  type WorkflowDoc,
  type WorkflowTests,
} from './data'

/**
 * One module store over localStorage for the definitions and the workflows,
 * so the two screens read the same agents and a reload keeps both. There is
 * no backend behind this sandbox.
 */

type State = { agents: AgentDef[]; workflows: AgentWorkflow[] }

const KEY = 'ai-vis.agents.v1'
/* The Underwriting suite opens with six cases picked to cover its paths:
   two that complete (one with a blocked action), an output check, the
   risk condition, a low-confidence stop and a tool failure. Its baseline is
   the seed draft's own run, as if approved before. */
const SEED_CASES = ['q-0412', 'q-0391', 'q-0415', 'q-0398', 'q-0384', 'p-1077']

function seedTests(): WorkflowTests {
  const byId = Object.fromEntries(SEED_AGENTS.map((a) => [a.id, a]))
  const nameOf = (id: string) => byId[id]?.name ?? id
  const draft = SEED_WORKFLOWS[0].draft
  return {
    cases: SEED_CASES,
    baseline: Object.fromEntries(SEED_CASES.map((c) => [c, expectOf(runCase(draft, byId, CASE_BY_ID[c], nameOf))])),
    baselineAt: '2026-12-17T09:30:00',
    lastRun: null,
  }
}

const SEED: State = {
  agents: SEED_AGENTS,
  workflows: SEED_WORKFLOWS.map((w) => (w.id === 'underwriting' ? { ...w, tests: seedTests() } : w)),
}

function load(): State {
  try {
    const raw = window.localStorage.getItem(KEY)
    if (!raw) return SEED
    const saved = JSON.parse(raw) as State
    if (!Array.isArray(saved.agents) || !Array.isArray(saved.workflows)) return SEED
    // Saved before testing existed: Underwriting gets its seed suite.
    return {
      ...saved,
      workflows: saved.workflows.map((w) => (w.id === 'underwriting' && !w.tests ? { ...w, tests: seedTests() } : w)),
    }
  } catch {
    return SEED
  }
}

let current: State = load()
const listeners = new Set<() => void>()

function set(next: State) {
  current = next
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    // Storage blocked: the state still holds for this page's life.
  }
  listeners.forEach((l) => l())
}

const now = () => new Date().toISOString()

const uid = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 8)}`

/** A doc with an agent taken out, and every link touching it or falling back to it. */
function withoutAgent(doc: WorkflowDoc, id: string): WorkflowDoc {
  return {
    nodes: doc.nodes.filter((n) => n.id !== id),
    links: doc.links
      .filter((l) => l.from !== id && l.to !== id)
      .map((l) => (l.fallback.kind === 'agent' && l.fallback.agentId === id ? { ...l, fallback: { kind: 'person' } } : l)),
  }
}

export const actions = {
  addAgent(): string {
    const id = uid('agent')
    set({ ...current, agents: [...current.agents, newAgent(id, current.agents.length + 1)] })
    return id
  },
  updateAgent(id: string, patch: Partial<AgentDef>) {
    set({ ...current, agents: current.agents.map((a) => (a.id === id ? { ...a, ...patch } : a)) })
  },
  /** Also takes it off every workflow, draft and published. */
  deleteAgent(id: string) {
    set({
      agents: current.agents.filter((a) => a.id !== id),
      workflows: current.workflows.map((w) =>
        w.draft.nodes.some((n) => n.id === id) || w.published?.nodes.some((n) => n.id === id)
          ? {
              ...w,
              draft: withoutAgent(w.draft, id),
              published: w.published && withoutAgent(w.published, id),
              updatedAt: now(),
            }
          : w,
      ),
    })
  },
  addWorkflow(): string {
    const id = uid('wf')
    const n = current.workflows.length + 1
    set({
      ...current,
      workflows: [...current.workflows, { id, name: `Workflow ${n}`, draft: blankDoc(), published: null, updatedAt: now() }],
    })
    return id
  },
  renameWorkflow(id: string, name: string) {
    set({ ...current, workflows: current.workflows.map((w) => (w.id === id ? { ...w, name, updatedAt: now() } : w)) })
  },
  /** Edits land on the draft; nothing reaches the published copy until Publish. */
  editDraft(id: string, fn: (d: WorkflowDoc) => WorkflowDoc) {
    set({
      ...current,
      workflows: current.workflows.map((w) => (w.id === id ? { ...w, draft: fn(w.draft), updatedAt: now() } : w)),
    })
  },
  publish(id: string) {
    set({
      ...current,
      workflows: current.workflows.map((w) => (w.id === id ? { ...w, published: w.draft, updatedAt: now() } : w)),
    })
  },
  discard(id: string) {
    set({
      ...current,
      workflows: current.workflows.map((w) => (w.id === id && w.published ? { ...w, draft: w.published, updatedAt: now() } : w)),
    })
  },
  deleteWorkflow(id: string) {
    set({ ...current, workflows: current.workflows.filter((w) => w.id !== id) })
  },
  addCase(wfId: string, caseId: string) {
    editTests(wfId, (t) => (t.cases.includes(caseId) ? t : { ...t, cases: [...t.cases, caseId] }))
  },
  removeCase(wfId: string, caseId: string) {
    editTests(wfId, (t) => {
      const baseline = { ...t.baseline }
      delete baseline[caseId]
      return {
        ...t,
        cases: t.cases.filter((c) => c !== caseId),
        baseline,
        lastRun: t.lastRun && { ...t.lastRun, runs: t.lastRun.runs.filter((r) => r.caseId !== caseId) },
      }
    })
  },
  saveRun(wfId: string, fingerprint: string, runs: CaseRun[]) {
    editTests(wfId, (t) => ({ ...t, lastRun: { at: now(), fingerprint, runs } }))
  },
  /** The last run becomes what every case in it is held to. */
  approveBaseline(wfId: string) {
    editTests(wfId, (t) =>
      t.lastRun
        ? {
            ...t,
            baseline: { ...t.baseline, ...Object.fromEntries(t.lastRun.runs.map((r) => [r.caseId, expectOf(r)])) },
            baselineAt: now(),
          }
        : t,
    )
  },
  removeFromDraft(wfId: string, nodeId: string) {
    if (nodeId === START || nodeId === END) return
    actions.editDraft(wfId, (d) => withoutAgent(d, nodeId))
  },
}

/** Tests sit beside the workflow, so editing them does not touch `updatedAt`. */
function editTests(id: string, fn: (t: WorkflowTests) => WorkflowTests) {
  set({ ...current, workflows: current.workflows.map((w) => (w.id === id ? { ...w, tests: fn(w.tests ?? NO_TESTS) } : w)) })
}

export function useAgentsStore() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => current,
  )
}

/** Workflows an agent sits on (draft or published). */
export const workflowsUsing = (s: State, agentId: string) =>
  s.workflows.filter((w) => w.draft.nodes.some((n) => n.id === agentId) || w.published?.nodes.some((n) => n.id === agentId))
