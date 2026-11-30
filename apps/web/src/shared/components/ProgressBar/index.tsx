import { cn } from '@lib/ui/lib/utils'

interface ProgressBarProps {
  /** 0 a 100; null = indeterminado (ainda sem total) */
  value: number | null
  label: string
  className?: string
}

export function ProgressBar({ value, label, className }: ProgressBarProps) {
  const clamped = value === null ? null : Math.min(100, Math.max(0, value))

  return (
    <div
      data-slot="progress-bar"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={clamped ?? undefined}
      className={cn('h-2 w-full overflow-hidden rounded-full bg-muted', className)}
    >
      <div
        className={cn(
          'h-full rounded-full bg-primary transition-[width] duration-500',
          clamped === null && 'w-1/3 animate-pulse'
        )}
        style={clamped === null ? undefined : { width: `${clamped}%` }}
      />
    </div>
  )
}
