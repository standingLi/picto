import { useEffect, useRef, type ReactNode } from 'react'

type Props = {
  label: string
  value: number
  min: number
  max: number
  step?: number
  onChange: (value: number) => void
  format?: (v: number) => string
  hint?: ReactNode
  className?: string
  resetValue?: number
  onTune?: () => void
}

export function SliderControl({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  format = (v) => String(Math.round(v * 100) / 100),
  hint,
  className,
  resetValue = 0,
  onTune,
}: Props) {
  const rootRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const stateRef = useRef({ value, onChange })
  const scrollRemainderRef = useRef(0)
  stateRef.current = { value, onChange }

  useEffect(() => {
    const root = rootRef.current
    if (!root) return

    const adjustWithTrackpad = (event: WheelEvent) => {
      const active = document.activeElement
      if (!(active instanceof HTMLInputElement) || !root.contains(active) || event.ctrlKey) return

      event.preventDefault()
      event.stopPropagation()
      const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY
      scrollRemainderRef.current -= delta
      const steps = Math.trunc(scrollRemainderRef.current / 8)
      if (steps === 0) return

      scrollRemainderRef.current -= steps * 8
      const next = Math.min(max, Math.max(min, stateRef.current.value + steps * step))
      const rounded = Number(next.toFixed(8))
      stateRef.current.value = rounded
      stateRef.current.onChange(rounded)
    }

    root.addEventListener('wheel', adjustWithTrackpad, { passive: false })
    return () => root.removeEventListener('wheel', adjustWithTrackpad)
  }, [max, min, step])

  return (
    <div
      ref={rootRef}
      className={`slider${className ? ` ${className}` : ''}`}
      onClick={(event) => {
        const target = event.target as HTMLElement
        if (target.closest('button, input')) return
        inputRef.current?.focus()
      }}
    >
      <span className="slider__meta">
        <span className="slider__label-group">
          <span className="slider__label">{label}</span>
          {onTune ? (
            <button
              type="button"
              className="slider__tune-btn"
              onClick={onTune}
              title={`Advanced ${label} controls`}
              aria-label={`Advanced ${label} controls`}
            >
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                <path d="M2 4h8M2 8h8" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />
                <circle cx="4.25" cy="4" r="1.2" fill="currentColor" />
                <circle cx="7.75" cy="8" r="1.2" fill="currentColor" />
              </svg>
            </button>
          ) : null}
        </span>
        <span className="slider__value">{format(value)}</span>
      </span>
      {hint}
      <input
        ref={inputRef}
        type="range"
        aria-label={label}
        title="Use arrow keys or two-finger scrolling for fine adjustments"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        onKeyDown={(e) => {
          if (e.key !== 'Escape') return
          e.preventDefault()
          e.stopPropagation()
          e.currentTarget.blur()
        }}
        onDoubleClick={() => onChange(resetValue)}
      />
    </div>
  )
}
