import React from 'react'

export function PageHeader({ title, subtitle }: { title?: string; subtitle?: string }) {
  return (
    <div className="mb-4">
      {title && <h1 className="text-2xl font-bold">{title}</h1>}
      {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
    </div>
  )
}

export function StatCard({ title, value }: { title?: string; value?: React.ReactNode }) {
  return (
    <div className="p-4 border rounded-lg">
      {title && <div className="text-sm text-muted-foreground">{title}</div>}
      {value !== undefined && <div className="text-xl font-semibold">{value}</div>}
    </div>
  )
}