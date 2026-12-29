import React from 'react'

export function Input({ className = '', type = 'text', ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      type={type}
      className={`flex h-9 w-full rounded-md border px-3 py-1 text-sm ${className}`}
      {...props}
    />
  )
}
