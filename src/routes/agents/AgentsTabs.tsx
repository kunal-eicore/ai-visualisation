import { useNavigate } from 'react-router-dom'
import { Tabs } from '@/components/ui/Tabs'

const TABS = { Definitions: '/agents/definitions', Workflows: '/agents/workflows' } as const
type Tab = keyof typeof TABS

/** The Agents section's two pages, switchable from either one whatever state
 *  the sidebar is in (collapsed, it only reaches Definitions). */
export function AgentsTabs({ value }: { value: Tab }) {
  const navigate = useNavigate()
  return (
    <div className="shrink-0 border-b border-default bg-surface-card px-4">
      <Tabs options={Object.keys(TABS) as Tab[]} value={value} onChange={(t) => navigate(TABS[t])} aria-label="Agents" />
    </div>
  )
}
