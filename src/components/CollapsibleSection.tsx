import { useState, type ReactNode } from 'react'

type Props = {
  title: string
  children: ReactNode
  defaultOpen?: boolean
  className?: string
}

export function CollapsibleSection({
  title,
  children,
  defaultOpen = true,
  className,
}: Props) {
  const [open, setOpen] = useState(defaultOpen)
  const sectionClass = ['panel-section', className].filter(Boolean).join(' ')

  return (
    <section className={sectionClass}>
      <button
        type="button"
        className="panel-section__header"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <span className="panel-section__title">{title}</span>
        <span className={`panel-section__chevron${open ? ' is-open' : ''}`} aria-hidden="true">
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
            <path
              d="M3.5 2L6.5 5L3.5 8"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      </button>
      {open ? <div className="panel-section__body">{children}</div> : null}
    </section>
  )
}
