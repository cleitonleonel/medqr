import { X } from 'lucide-react'
import { useState } from 'react'
import { cn } from '@/lib/utils'

export function TagInput({ value, onChange, placeholder, id }: { value: string[]; onChange: (v: string[]) => void; placeholder?: string; id?: string }) {
  const [draft, setDraft] = useState('')
  const add = (raw: string) => {
    const items = raw.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean)
    if (items.length) onChange([...value, ...items.filter((i) => !value.includes(i))])
    setDraft('')
  }
  return (
    <div className="flex min-h-10 flex-wrap items-center gap-1.5 rounded-md border border-input bg-card px-2 py-1.5 focus-within:ring-2 focus-within:ring-ring">
      {value.map((t) => (
        <span key={t} className="inline-flex items-center gap-1 rounded-full bg-secondary py-0.5 pl-2.5 pr-1 text-xs font-medium">
          {t}
          <button type="button" aria-label={`Remover ${t}`} className="rounded-full p-0.5 hover:bg-destructive/15 hover:text-destructive" onClick={() => onChange(value.filter((v) => v !== t))}>
            <X className="size-3" />
          </button>
        </span>
      ))}
      <input
        id={id}
        value={draft}
        placeholder={value.length ? '' : placeholder ?? 'Digite e pressione Enter'}
        className={cn('min-w-[8rem] flex-1 bg-transparent px-1 py-0.5 text-sm outline-none focus-visible:ring-0 focus-visible:ring-offset-0')}
        onChange={(e) => (/[,;]$/.test(e.target.value) ? add(e.target.value) : setDraft(e.target.value))}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); add(draft) }
          else if (e.key === 'Backspace' && !draft && value.length) onChange(value.slice(0, -1))
        }}
        onBlur={() => draft && add(draft)}
      />
    </div>
  )
}
