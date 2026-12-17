import { type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Lock } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Switch } from '@/components/ui/Switch'
import { ConnectorTile } from '@/components/workspace/ConnectorsMenu'
import { RailRow } from '@/components/workspace/Shell'
import { FIELD } from '@/components/workspace/field'
import { ChipRow, FormGroup, FormPage, FormRow, Stepper } from '@/components/workspace/form'
import { cn } from '@/lib/cn'
import { CONNECTORS, KIND_LABEL, STATUS, type Connector } from '@/routes/harness/connectors/data'
import { SelectMenu } from '../queue/Menu'
import { STAGES } from '../run/script'
import {
  MAX_CONCURRENT,
  RETRY_OPTIONS,
  TIMEOUT_OPTIONS,
  connectorsOf,
  stageIndexOf,
  useAgentSettings,
  type AgentConfig,
  type AgentSettings,
  type StageId,
} from './settings'

const GLOBAL = 'global'

/**
 * Agent settings: the Underwriting workflow's agents and what each runs
 * with. Hybrid and Autonomous both read these.
 *
 * A list on the left in workflow order, with the shared connectors on top;
 * the picked item's settings on the right. One place to change each thing:
 * the on/off switch lives in the detail header, not on the list rows. Every
 * change applies at once and is kept across reloads; there is no save step.
 *
 * The selection is in `?agent=` (the station panel links straight to one).
 */
export function AgentSettingsScreen() {
  const { settings, updateAgent, toggleGlobal } = useAgentSettings()
  const [params, setParams] = useSearchParams()
  const picked = params.get('agent')
  const selectedId = picked === GLOBAL || settings.agents.some((a) => a.id === picked) ? picked! : settings.agents[0].id
  const select = (id: string) => setParams({ agent: id }, { replace: true })
  const agent = settings.agents.find((a) => a.id === selectedId)
  const on = settings.agents.filter((a) => a.active).length

  return (
    <div className="grid h-full grid-cols-[280px_minmax(0,1fr)] overflow-hidden bg-surface-card">
      <nav aria-label="Agents" className="flex min-h-0 flex-col border-r border-default">
        <div className="shrink-0 border-b border-default px-4 py-4">
          <h1 className="text-md font-semibold text-default">Agent settings</h1>
          <p className="font-mono text-xs text-subtle">
            Underwriting · {on} of {settings.agents.length} on
          </p>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <RailRow selected={selectedId === GLOBAL} onClick={() => select(GLOBAL)}>
            <span className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-default">Shared connectors</span>
              <span className="font-mono text-xs text-subtle">{settings.global.length}</span>
            </span>
          </RailRow>
          {settings.agents.map((a) => (
            <RailRow key={a.id} selected={selectedId === a.id} onClick={() => select(a.id)}>
              <span className="flex items-center justify-between gap-2">
                <span className={cn('truncate text-sm font-medium', a.active ? 'text-default' : 'text-subtle')}>{a.name}</span>
                {!a.active && <Badge tone="neutral">Off</Badge>}
              </span>
              <span className="font-mono text-xs text-subtle">
                {STAGES[stageIndexOf(a.role)].label} · {a.maxConcurrent} at once
              </span>
            </RailRow>
          ))}
        </div>
      </nav>

      <div className="min-h-0 overflow-y-auto">
        {/* Keyed, so switching agents replays the entrance. */}
        <div key={selectedId} className="animate-view-in">
          {agent ? (
            <AgentForm agent={agent} settings={settings} onChange={(patch) => updateAgent(agent.id, patch)} />
          ) : (
            <GlobalForm settings={settings} onToggle={toggleGlobal} />
          )}
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- forms


function AgentForm({
  agent,
  settings,
  onChange,
}: {
  agent: AgentConfig
  settings: AgentSettings
  onChange: (patch: Partial<AgentConfig>) => void
}) {
  return (
    <FormPage
      title={agent.name}
      eyebrow={STAGES[stageIndexOf(agent.role)].label}
      trailing={
        <label className="flex items-center gap-2.5 text-sm font-medium text-default">
          {agent.active ? 'On' : 'Off'}
          <Switch checked={agent.active} onChange={() => onChange({ active: !agent.active })} label={`${agent.name} on`} />
        </label>
      }
    >
      <FormGroup title="Work">
        <FormRow label="Role" htmlFor="agent-role">
          <RoleMenu value={agent.role} onChange={(role) => onChange({ role })} />
        </FormRow>
        <FormRow label="Cases at once">
          <Stepper
            value={agent.maxConcurrent}
            min={1}
            max={MAX_CONCURRENT}
            label="Cases at once"
            onChange={(maxConcurrent) => onChange({ maxConcurrent })}
          />
        </FormRow>
        <FormRow label="Approve before moving on">
          <Switch
            checked={agent.humanApproval}
            onChange={() => onChange({ humanApproval: !agent.humanApproval })}
            label="Approve before moving on"
          />
        </FormRow>
        <FormRow label="Retries on tool failure">
          <ChipRow
            label="Retries on tool failure"
            options={RETRY_OPTIONS}
            value={agent.retries}
            format={(n) => String(n)}
            onChange={(retries) => onChange({ retries })}
          />
        </FormRow>
        <FormRow label="Timeout per case">
          <ChipRow
            label="Timeout per case"
            options={TIMEOUT_OPTIONS}
            value={agent.timeoutMin}
            format={(n) => `${n} min`}
            onChange={(timeoutMin) => onChange({ timeoutMin })}
          />
        </FormRow>
      </FormGroup>

      <FormGroup title="Instructions">
        <label className="sr-only" htmlFor="agent-instructions">
          Instructions
        </label>
        <textarea
          id="agent-instructions"
          rows={3}
          value={agent.instructions}
          onChange={(e) => onChange({ instructions: e.target.value })}
          className={cn(FIELD, 'resize-y')}
        />
      </FormGroup>

      <FormGroup title="Connectors" aside={`${connectorsOf(settings, agent).length} of ${CONNECTORS.length}`}>
        <ul className="flex flex-col">
          {CONNECTORS.map((c) => {
            const shared = settings.global.includes(c.id)
            const own = agent.connectors.includes(c.id)
            return (
              <ConnectorRow key={c.id} c={c}>
                {shared ? (
                  <span title="Shared with every agent" className="inline-flex items-center gap-1.5 text-xs text-muted">
                    <Lock aria-hidden className="h-3 w-3" />
                    Shared
                  </span>
                ) : (
                  <Switch
                    checked={own}
                    onChange={() =>
                      onChange({ connectors: own ? agent.connectors.filter((x) => x !== c.id) : [...agent.connectors, c.id] })
                    }
                    label={`Connect ${c.label} to ${agent.name}`}
                  />
                )}
              </ConnectorRow>
            )
          })}
        </ul>
      </FormGroup>
    </FormPage>
  )
}

function GlobalForm({ settings, onToggle }: { settings: AgentSettings; onToggle: (id: string) => void }) {
  return (
    <FormPage title="Shared connectors" eyebrow="Every agent">
      <FormGroup title="Connectors" aside={`${settings.global.length} of ${CONNECTORS.length}`}>
        <ul className="flex flex-col">
          {CONNECTORS.map((c) => (
            <ConnectorRow key={c.id} c={c}>
              <Switch checked={settings.global.includes(c.id)} onChange={() => onToggle(c.id)} label={`Share ${c.label} with every agent`} />
            </ConnectorRow>
          ))}
        </ul>
      </FormGroup>
    </FormPage>
  )
}

// ------------------------------------------------------------ form parts



function ConnectorRow({ c, children }: { c: Connector; children: ReactNode }) {
  const status = STATUS[c.status]
  return (
    <li className="flex h-12 items-center gap-3 border-b border-subtle last:border-0">
      <ConnectorTile item={c} />
      <span className="min-w-0 truncate text-sm text-default">{c.label}</span>
      <span className="font-mono text-xs text-muted">{KIND_LABEL[c.kind]}</span>
      {c.status !== 'connected' && (
        <Badge tone={status.tone} dot={c.status === 'error'}>
          {status.label}
        </Badge>
      )}
      <span className="ml-auto flex shrink-0 justify-end">{children}</span>
    </li>
  )
}

function RoleMenu({ value, onChange }: { value: StageId; onChange: (v: StageId) => void }) {
  return (
    <SelectMenu
      id="agent-role"
      label="Role"
      value={value}
      options={STAGES.map((s) => ({ key: s.id, label: s.label }))}
      onChange={(k) => onChange(k as StageId)}
      className="w-[200px]"
    />
  )
}


