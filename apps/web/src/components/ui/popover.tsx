import * as PopoverPrimitive from '@radix-ui/react-popover'
import * as React from 'react'

import { ignoreEscapeWhileComposing } from '@/lib/submitShortcut'
import { cn } from '@/lib/utils'

// shadcn's Popover, with the repo's surface tokens (the same look as
// `DropdownMenuContent`). Used by `EntitySwitcher`
// (`components/shared/EntitySwitcher`).

const Popover = PopoverPrimitive.Root

const PopoverTrigger = PopoverPrimitive.Trigger

const PopoverAnchor = PopoverPrimitive.Anchor

const PopoverContent = React.forwardRef<
  React.ElementRef<typeof PopoverPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Content>
>(
  (
    { className, align = 'center', sideOffset = 4, onEscapeKeyDown, ...props },
    ref,
  ) => (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        ref={ref}
        align={align}
        sideOffset={sideOffset}
        className={cn(
          `z-50 w-72 p-1 outline-none
        rounded-sm border border-accessory-default
        bg-background-surface text-foreground shadow-md
        origin-[--radix-popover-content-transform-origin]`,
          className,
        )}
        {...props}
        // An Escape that ends an IME composition is the IME's: the layer stays
        // open (Radix hears Escape before the focused field does)
        onEscapeKeyDown={ignoreEscapeWhileComposing(onEscapeKeyDown)}
      />
    </PopoverPrimitive.Portal>
  ),
)
PopoverContent.displayName = PopoverPrimitive.Content.displayName

export { Popover, PopoverAnchor, PopoverContent, PopoverTrigger }
