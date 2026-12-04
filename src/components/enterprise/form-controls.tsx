import type { InputHTMLAttributes } from 'react'
import type { EnterpriseLanguage } from './labels'

export function LanguageSwitch({ value, onChange }: {
  value: EnterpriseLanguage
  onChange: (language: EnterpriseLanguage) => void
}) {
  const next = value === 'en' ? 'ta' : 'en'
  return <button type="button" lang={next} className="rounded-md border px-3 py-2" onClick={() => onChange(next)}>
    {next === 'ta' ? 'தமிழ்' : 'English'}
  </button>
}

export function Field({ label, ...input }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return <label className="grid gap-1.5 text-sm font-medium">
    {label}
    <input required {...input} className="min-w-0 rounded-md border bg-background px-3 py-2" />
  </label>
}

export const actionClass = 'rounded-md bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50'
