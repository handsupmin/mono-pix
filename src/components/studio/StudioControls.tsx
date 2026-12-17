import { cn } from '@/lib/utils'
import { rgbToHex, type RGB } from '@/lib/pixel-ops'

export function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <span className="text-[10px] text-muted-foreground font-medium uppercase tracking-wider">
      {children}
    </span>
  )
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T
  options: [T, string][]
  onChange: (value: T) => void
}) {
  return (
    <div className="flex gap-1">
      {options.map(([option, label]) => (
        <button
          key={option}
          onClick={() => onChange(option)}
          className={cn(
            'flex-1 text-[11px] px-2 py-1 rounded-md font-medium transition-colors',
            value === option
              ? 'bg-primary text-primary-foreground'
              : 'bg-muted hover:bg-muted/70 text-foreground',
          )}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

export function RangeField({
  label,
  value,
  min,
  max,
  suffix = '',
  disabled,
  onChange,
}: {
  label: React.ReactNode
  value: number
  min: number
  max: number
  suffix?: string
  disabled?: boolean
  onChange: (value: number) => void
}) {
  return (
    <label className={cn('flex flex-col gap-1', disabled && 'opacity-40')}>
      <span className="flex items-center justify-between">
        <FieldLabel>{label}</FieldLabel>
        <span className="text-[11px] font-mono font-medium tabular-nums">
          {value}
          {suffix}
        </span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-primary h-1.5 cursor-pointer disabled:cursor-not-allowed"
      />
    </label>
  )
}

export function ToggleRow({
  label,
  hint,
  checked,
  onChange,
  children,
}: {
  label: string
  hint?: string
  checked: boolean
  onChange: (checked: boolean) => void
  children?: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <button
        onClick={() => onChange(!checked)}
        className="flex items-start gap-2 text-left group"
        role="switch"
        aria-checked={checked}
      >
        <span
          className={cn(
            'mt-0.5 w-6 h-3.5 shrink-0 rounded-full p-0.5 transition-colors',
            checked ? 'bg-primary' : 'bg-muted-foreground/30',
          )}
        >
          <span
            className={cn(
              'block w-2.5 h-2.5 rounded-full bg-background transition-transform',
              checked && 'translate-x-2.5',
            )}
          />
        </span>
        <span className="flex flex-col">
          <span className="text-xs font-medium">{label}</span>
          {hint && <span className="text-[10px] text-muted-foreground leading-snug">{hint}</span>}
        </span>
      </button>
      {checked && children && <div className="pl-8">{children}</div>}
    </div>
  )
}

export function Swatch({
  color,
  selected,
  size = 'md',
  onClick,
  title,
}: {
  color: RGB
  selected?: boolean
  size?: 'sm' | 'md'
  onClick?: () => void
  title?: string
}) {
  const hex = rgbToHex(color)
  const className = cn(
    'shrink-0 border border-black/10 dark:border-white/15',
    size === 'sm' ? 'w-2.5 h-2.5' : 'w-6 h-6 rounded-md',
    onClick && 'transition-transform hover:scale-110',
    selected && 'ring-2 ring-primary ring-offset-1 ring-offset-background',
  )
  if (!onClick)
    return <span className={className} style={{ backgroundColor: hex }} title={title ?? hex} />
  return (
    <button
      onClick={onClick}
      className={className}
      style={{ backgroundColor: hex }}
      title={title ?? hex}
      aria-label={title ?? hex}
    />
  )
}
