import { useNavigate } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { AgentsTabs } from './AgentsTabs'
import { END, START, fmtWhen, statusOf } from './data'
import { actions, useAgentsStore } from './store'

const TH = 'px-3 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted'

/** Every agent workflow. A row opens its canvas; New workflow opens a blank one. */
export function WorkflowList() {
  const { workflows } = useAgentsStore()
  const navigate = useNavigate()
  const open = (id: string) => navigate(`/agents/workflows/${id}`)

  return (
    <div className="flex h-full flex-col overflow-hidden bg-surface-page">
      <AgentsTabs value="Workflows" />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-6 px-8 py-8">
          <header className="flex items-center gap-4">
            <div className="min-w-0 flex-1">
              <h1 className="text-xl font-semibold text-default">Workflows</h1>
              <p className="font-mono text-xs text-subtle">{workflows.length} workflows</p>
            </div>
            <Button size="sm" icon={<Plus aria-hidden className="h-3.5 w-3.5" />} onClick={() => open(actions.addWorkflow())}>
              New workflow
            </Button>
          </header>

          <div className="overflow-x-auto rounded-lg border border-default bg-surface-card">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-default">
                  <th className={TH}>Name</th>
                  <th className={TH}>Agents</th>
                  <th className={TH}>Links</th>
                  <th className={TH}>Status</th>
                  <th className={TH}>Last changed</th>
                </tr>
              </thead>
              <tbody>
                {workflows.map((w) => {
                  const status = statusOf(w)
                  const agents = w.draft.nodes.filter((n) => n.id !== START && n.id !== END).length
                  return (
                    <tr
                      key={w.id}
                      tabIndex={0}
                      onClick={() => open(w.id)}
                      onKeyDown={(e) => e.key === 'Enter' && open(w.id)}
                      className="cursor-pointer border-b border-subtle transition-colors duration-base last:border-0 hover:bg-brand-50 focus-visible:bg-brand-50 focus-visible:outline-none"
                    >
                      <td className="px-3 py-3 text-sm font-medium text-default">{w.name}</td>
                      <td className="px-3 py-3 font-mono text-sm text-default">{agents}</td>
                      <td className="px-3 py-3 font-mono text-sm text-default">{w.draft.links.length}</td>
                      <td className="px-3 py-3">
                        <Badge tone={status.tone}>{status.label}</Badge>
                      </td>
                      <td className="px-3 py-3 font-mono text-sm text-muted">{fmtWhen(w.updatedAt)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  )
}
