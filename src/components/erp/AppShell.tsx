import React from 'react'

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex bg-background text-foreground">
      <main className="flex-1 min-w-0 p-4 md:p-6">{children}</main>
    </div>
  )
}

export default AppShell