import * as React from 'react'
import { cn } from '@/lib/utils'

const base =
  'w-full rounded-lg border border-input bg-background/70 px-3.5 text-sm text-foreground shadow-sm transition-colors placeholder:text-muted-foreground/75 hover:border-foreground/30 focus:border-accent focus:bg-background disabled:opacity-50'

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...p }, ref) => (
  <input ref={ref} className={cn(base, 'h-11', className)} {...p} />
))
Input.displayName = 'Input'

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...p }, ref) => (
  <textarea ref={ref} className={cn(base, 'min-h-[96px] py-2.5', className)} {...p} />
))
Textarea.displayName = 'Textarea'

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(({ className, ...p }, ref) => (
  <select ref={ref} className={cn(base, 'h-11 pr-8', className)} {...p} />
))
Select.displayName = 'Select'
