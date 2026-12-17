import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown } from 'lucide-react'
import { FIELD } from '@/components/workspace/field'
import { cn } from '@/lib/cn'

export type MenuItem = {
  key: string
  label: string
  disabled?: boolean
  /** A short state on the right of the item, in mono ("Off", "Done"). */
  meta?: string
  /** Set on an on/off item: it draws a switch, and choosing it flips the
   *  switch without closing the menu. */
  checked?: boolean
}

/**
 * §4.3 menu container — surface card, radius 8, padding 4, items radius 4
 * (8 − 4, hard rule 9), selected item `brand/bg` + `text/brand`.
 *
 * Portalled and fixed-positioned for the same reason `Anchored.tsx` is: the
 * row menus live inside the table's `overflow-x-auto` wrapper, which clips on
 * both axes.
 */
export function Menu({
  trigger,
  items,
  value,
  onSelect,
  align = 'left',
  label,
}: {
  trigger: (props: { open: boolean; toggle: () => void }) => ReactNode
  items: MenuItem[]
  value?: string | null
  onSelect: (key: string) => void
  align?: 'left' | 'right'
  label: string
}) {
  const anchor = useRef<HTMLSpanElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)

  useLayoutEffect(() => {
    if (!open || !anchor.current) return
    const place = () => {
      const r = anchor.current!.getBoundingClientRect()
      // Below the trigger when the list fits there; above it when it does
      // not and there is more room above (the last rows of a long form);
      // otherwise pinned inside the window. Sideways it starts at its
      // aligned edge and is pushed back in when it would cross either side
      // (a right-aligned menu on a left rail). Measured once the card exists;
      // a list taller than the window scrolls inside the card.
      const margin = 8
      const h = Math.min(card.current?.offsetHeight ?? 0, window.innerHeight - margin * 2)
      const w = card.current?.offsetWidth ?? 0
      const below = r.bottom + 4
      const above = r.top - 4 - h
      const fitsBelow = below + h <= window.innerHeight - margin
      const top = fitsBelow
        ? below
        : above >= margin
          ? above
          : Math.max(margin, window.innerHeight - margin - h)
      const want = align === 'left' ? r.left : r.right - w
      const left = Math.max(margin, Math.min(want, window.innerWidth - margin - w))
      setPos({ top, left })
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open, align])

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      const t = e.target as Node
      if (!anchor.current?.contains(t) && !card.current?.contains(t)) setOpen(false)
    }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', esc)
    }
  }, [open])

  return (
    <>
      <span ref={anchor} className="inline-flex">
        {trigger({ open, toggle: () => setOpen((o) => !o) })}
      </span>
      {/* Rendered hidden until placed, so the card can be measured first. */}
      {open &&
        createPortal(
          <div
            ref={card}
            role="menu"
            aria-label={label}
            style={{
              ...(pos ? { top: pos.top, left: pos.left } : { top: 0, left: 0, visibility: 'hidden' }),
              maxHeight: 'calc(100vh - 16px)',
            }}
            className="fixed z-50 min-w-[168px] overflow-y-auto rounded-lg border border-default bg-surface-card p-1 shadow-classic"
          >
            {items.map((item) => {
              const selected = value === item.key
              return (
                <button
                  key={item.key}
                  type="button"
                  role={item.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
                  aria-checked={item.checked}
                  disabled={item.disabled}
                  onClick={() => {
                    onSelect(item.key)
                    if (item.checked === undefined) setOpen(false)
                  }}
                  className={cn(
                    'flex h-8 w-full items-center gap-2 rounded-sm px-2.5 text-left text-sm font-medium transition-colors duration-base',
                    'focus-visible:outline-none focus-visible:shadow-focus disabled:cursor-not-allowed disabled:text-disabled',
                    selected ? 'bg-brand-bg text-brand-fg' : 'text-default hover:bg-surface-sunken disabled:hover:bg-transparent',
                  )}
                >
                  <span className="flex-1 truncate">{item.label}</span>
                  {item.meta && <span className="shrink-0 font-mono text-xs font-normal text-muted">{item.meta}</span>}
                  {item.checked !== undefined && <SwitchMark on={item.checked} disabled={item.disabled} />}
                  {selected && <Check aria-hidden className="h-3.5 w-3.5" />}
                </button>
              )
            })}
          </div>,
          document.body,
        )}
    </>
  )
}

/** The look of `Switch`, drawn inside a menu item: the item is the control,
 *  so the switch itself must not be a second button. */
function SwitchMark({ on, disabled }: { on: boolean; disabled?: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        'relative h-5 w-9 shrink-0 rounded-full transition-colors duration-base',
        disabled ? 'bg-neutral-200' : on ? 'bg-brand-500' : 'bg-neutral-300',
      )}
    >
      <span
        className={cn(
          'absolute top-0.5 h-4 w-4 rounded-full bg-surface-card shadow-card transition-all duration-base',
          on ? 'left-[18px]' : 'left-0.5',
        )}
      />
    </span>
  )
}

/**
 * A dropdown that reads as a field: the FIELD recipe as the trigger, `Menu`
 * as the list. One component for the queue's filters, an agent's role and
 * the intake rules, so they cannot drift apart.
 */
export function SelectMenu({
  label,
  value,
  options,
  onChange,
  placeholder,
  disabled,
  id,
  className,
}: {
  /** Accessible name of the trigger and the menu. */
  label: string
  value: string | null
  options: { key: string; label: string }[]
  onChange: (key: string) => void
  /** Shown, muted, when `value` is null. */
  placeholder?: string
  disabled?: boolean
  id?: string
  /** Width and radius of the trigger. */
  className?: string
}) {
  const current = options.find((o) => o.key === value)?.label
  return (
    <Menu
      label={label}
      value={value}
      items={options}
      onSelect={onChange}
      trigger={({ open, toggle }) => (
        <button
          id={id}
          type="button"
          aria-label={id ? undefined : label}
          aria-haspopup="menu"
          aria-expanded={open}
          disabled={disabled}
          onClick={toggle}
          className={cn(
            // cn() doesn't merge, so FIELD's w-full is dropped rather than overridden.
            FIELD.replace('w-full ', ''),
            'flex h-8 items-center justify-between gap-2 py-0 text-left',
            'disabled:cursor-not-allowed disabled:bg-neutral-50 disabled:text-disabled',
            open && 'border-focus shadow-focus-field',
            className,
          )}
        >
          <span className={cn('truncate', !current && 'text-muted')}>{current ?? placeholder}</span>
          <ChevronDown aria-hidden className={cn('h-4 w-4 shrink-0 text-muted transition-transform duration-base', open && 'rotate-180')} />
        </button>
      )}
    />
  )
}
