import * as CheckboxPrimitive from '@radix-ui/react-checkbox'
import { Check, Minus } from 'lucide-react'
import * as React from 'react'

import { useFormLocked } from '@/components/shared/FormLock'
import { cn } from '@/lib/utils'

const Checkbox = React.forwardRef<
  React.ElementRef<typeof CheckboxPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof CheckboxPrimitive.Root>
>(({ className, disabled, ...props }, ref) => {
  const locked = useFormLocked()
  return (
    <CheckboxPrimitive.Root
      ref={ref}
      disabled={disabled || locked}
      className={cn(
        `group grid place-content-center peer h-4 w-4 shrink-0 rounded-sm 
      border border-foreground-muted 
      cursor-pointer
      disabled:cursor-not-allowed disabled:opacity-disabled 
      data-[state=checked]:bg-foreground-muted data-[state=checked]:text-foreground-colorless-inverse
      data-[state=indeterminate]:bg-foreground-muted data-[state=indeterminate]:text-foreground-colorless-inverse`,
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator
        className={cn('grid place-content-center text-current')}
      >
        {/* `checked="indeterminate"` (aria-checked="mixed") shows a dash,
          for the select-all checkbox of Select mode */}
        <Check className="h-4 w-4 group-data-[state=indeterminate]:hidden" />
        <Minus className="hidden h-4 w-4 group-data-[state=indeterminate]:block" />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  )
})
Checkbox.displayName = CheckboxPrimitive.Root.displayName

export { Checkbox }
