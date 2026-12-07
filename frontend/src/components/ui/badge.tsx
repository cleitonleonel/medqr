import { cva, type VariantProps } from 'class-variance-authority'
import * as React from 'react'
import { cn } from '@/lib/utils'

const badge = cva('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium', {
  variants: {
    variant: {
      default: 'bg-secondary text-secondary-foreground',
      ok: 'bg-ok/15 text-ok',
      warn: 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
      blood: 'bg-destructive text-destructive-foreground font-semibold',
      danger: 'bg-destructive/12 text-destructive',
    },
  },
  defaultVariants: { variant: 'default' },
})
export const Badge = ({ className, variant, ...p }: React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badge>) => (
  <span className={cn(badge({ variant }), className)} {...p} />
)
