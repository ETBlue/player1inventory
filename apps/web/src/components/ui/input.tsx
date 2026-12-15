import * as React from 'react'

import { useFormLocked } from '@/components/shared/FormLock'
import { cn } from '@/lib/utils'

interface InputProps extends React.ComponentProps<'input'> {
  error?: string | undefined
}

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, error, readOnly, ...props }, ref) => {
    // While the form saves the field is read only, not disabled: it keeps
    // the focus (design guide, *Patterns › Forms*, *While a save runs*)
    const locked = useFormLocked()
    return (
      <div className="w-full">
        <input
          type={type}
          className={cn(
            `flex h-8 w-full px-2 py-0
            file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground
            placeholder:text-accessory-emphasized
            disabled:cursor-not-allowed disabled:opacity-disabled md:text-sm
            border border-accessory bg-background-surface
            rounded-sm`,
            error && 'border-importance-destructive-foreground',
            // Dimmed: only the surface and the border. The text keeps its
            // colour and no opacity, so it still passes WCAG AA
            'data-[locked]:bg-background-base data-[locked]:border-accessory-muted',
            className,
          )}
          ref={ref}
          readOnly={readOnly || locked}
          data-locked={locked || undefined}
          {...props}
        />
        {error && (
          <p className="text-sm text-importance-destructive-foreground mt-1">
            {error}
          </p>
        )}
      </div>
    )
  },
)
Input.displayName = 'Input'

export { Input }
