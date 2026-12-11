import type { ReactNode } from 'react'

type Props = {
  title: string
  children: ReactNode
  className?: string
}

export function CollapsibleSection({
  title,
  children,
  className,
}: Props) {
  const sectionClass = ['panel-section', className].filter(Boolean).join(' ')

  return (
    <section className={sectionClass}>
      <div className="panel-section__header">
        <span className="panel-section__title">{title}</span>
      </div>
      <div className="panel-section__body">{children}</div>
    </section>
  )
}
