import * as TabsPrimitive from '@radix-ui/react-tabs'
import * as React from 'react'
import { cn } from '@/lib/utils'

export const Tabs = TabsPrimitive.Root
export const TabsList = React.forwardRef<React.ElementRef<typeof TabsPrimitive.List>, React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>>(
  ({ className, ...p }, ref) => (
    <TabsPrimitive.List
      ref={ref}
      className={cn('flex flex-wrap gap-1.5 rounded-2xl border border-border/65 bg-surface-low p-1.5', className)}
      {...p}
    />
  ),
)
TabsList.displayName = 'TabsList'
export const TabsTrigger = React.forwardRef<React.ElementRef<typeof TabsPrimitive.Trigger>, React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>>(
  ({ className, ...p }, ref) => (
    <TabsPrimitive.Trigger
      ref={ref}
      className={cn(
        'inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full px-3.5 py-2 text-sm font-medium text-muted-foreground transition-all hover:bg-surface-high/60 hover:text-foreground data-[state=active]:bg-primary-container data-[state=active]:font-semibold data-[state=active]:text-primary-onContainer data-[state=active]:shadow-[0_1px_2px_rgba(0,0,0,0.06)]',
        className,
      )}
      {...p}
    />
  ),
)
TabsTrigger.displayName = 'TabsTrigger'
export const TabsContent = React.forwardRef<React.ElementRef<typeof TabsPrimitive.Content>, React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>>(
  ({ className, ...p }, ref) => <TabsPrimitive.Content ref={ref} className={cn('tab-enter mt-5', className)} {...p} />,
)
TabsContent.displayName = 'TabsContent'
