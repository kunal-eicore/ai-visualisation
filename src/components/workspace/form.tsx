import type { ReactNode } from 'react'
import { Minus, Plus } from 'lucide-react'
import { Chip } from '@/components/ui/Chip'

/**
 * The settings-form parts: a 720 page, titled groups, label/control rows, a
 * stepper and a chip row. Lifted out of Agent settings so the agent
 * definitions screen runs on the same ones.
 */

export function FormPage({
  title,
  eyebrow,
  trailing,
  children,
}: {
  title: ReactNode
  eyebrow: string
  trailing?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="mx-auto flex max-w-[720px] flex-col gap-8 px-8 py-8">
      <header className="flex items-center gap-4">
        <div className="min-w-0 flex-1">
          <p className="font-mono text-xs text-subtle">{eyebrow}</p>
          <h2 className="truncate text-xl font-semibold text-default">{title}</h2>
        </div>
        {trailing}
      </header>
      {children}
    </div>
  )
}

export function FormGroup({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between border-b border-default pb-2">
        <h3 className="text-sm font-semibold text-default">{title}</h3>
        {aside && <span className="font-mono text-xs text-subtle">{aside}</span>}
      </div>
      <div className="flex flex-col pt-2">{children}</div>
    </section>
  )
}

export function FormRow({ label, htmlFor, children }: { label: string; htmlFor?: string; children: ReactNode }) {
  return (
    <div className="grid min-h-12 grid-cols-[220px_minmax(0,1fr)] items-center gap-4 border-b border-subtle py-1.5 last:border-0">
      <label htmlFor={htmlFor} className="text-sm text-default">
        {label}
      </label>
      <div className="flex min-w-0 items-center">{children}</div>
    </div>
  )
}

export function Stepper({
  value,
  min,
  max,
  label,
  onChange,
}: {
  value: number
  min: number
  max: number
  label: string
  onChange: (n: number) => void
}) {
  const btn =
    'inline-flex h-8 w-8 items-center justify-center text-default transition-colors duration-base hover:bg-surface-sunken focus-visible:outline-none focus-visible:shadow-focus disabled:cursor-not-allowed disabled:text-disabled disabled:hover:bg-transparent'
  return (
    <div role="group" aria-label={label} className="inline-flex items-center overflow-hidden rounded-md border border-strong">
      <button type="button" aria-label="Fewer" disabled={value <= min} onClick={() => onChange(value - 1)} className={btn}>
        <Minus aria-hidden className="h-3.5 w-3.5" />
      </button>
      <output aria-live="polite" className="w-10 border-x border-strong text-center font-mono text-sm leading-8 text-default">
        {value}
      </output>
      <button type="button" aria-label="More" disabled={value >= max} onClick={() => onChange(value + 1)} className={btn}>
        <Plus aria-hidden className="h-3.5 w-3.5" />
      </button>
    </div>
  )
}

export function ChipRow<T>({
  label,
  options,
  value,
  format,
  onChange,
}: {
  label: string
  options: readonly T[]
  value: T
  format: (v: T) => string
  onChange: (v: T) => void
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((v) => (
        <Chip key={String(v)} label={format(v)} selected={value === v} onClick={() => onChange(v)} />
      ))}
    </div>
  )
}
