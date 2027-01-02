import * as DropdownMenuPrimitive from '@radix-ui/react-dropdown-menu'
import { Check, ChevronRight, Circle, Square } from 'lucide-react'
import * as React from 'react'

import { cn } from '@/lib/utils'

const DropdownMenu = DropdownMenuPrimitive.Root

const DropdownMenuTrigger = DropdownMenuPrimitive.Trigger

const DropdownMenuGroup = DropdownMenuPrimitive.Group

const DropdownMenuPortal = DropdownMenuPrimitive.Portal

const DropdownMenuSub = DropdownMenuPrimitive.Sub

const DropdownMenuRadioGroup = DropdownMenuPrimitive.RadioGroup

const DropdownMenuSubTrigger = React.forwardRef<
  React.ElementRef<typeof DropdownMenuPrimitive.SubTrigger>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.SubTrigger> & {
    inset?: boolean
  }
>(({ className, inset, children, ...props }, ref) => (
  <DropdownMenuPrimitive.SubTrigger
    ref={ref}
    className={cn(
      `flex items-center gap-2 px-2 py-1.5 
      cursor-default select-none text-sm 
      data-[state=open]:bg-background-surface 
      [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0`,
      inset && 'pl-8',
      className,
    )}
    {...props}
  >
    {children}
    <ChevronRight className="ml-auto" />
  </DropdownMenuPrimitive.SubTrigger>
))
DropdownMenuSubTrigger.displayName =
  DropdownMenuPrimitive.SubTrigger.displayName

const DropdownMenuSubContent = React.forwardRef<
  React.ElementRef<typeof DropdownMenuPrimitive.SubContent>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.SubContent>
>(({ className, ...props }, ref) => (
  <DropdownMenuPrimitive.SubContent
    ref={ref}
    className={cn(
      `z-50 min-w-[8rem] p-1 overflow-hidden
      rounded-sm border border-accessory-default
      bg-background-surface text-foreground shadow-lg
      origin-[--radix-dropdown-menu-content-transform-origin]`,
      className,
    )}
    {...props}
  />
))
DropdownMenuSubContent.displayName =
  DropdownMenuPrimitive.SubContent.displayName

const DropdownMenuContent = React.forwardRef<
  React.ElementRef<typeof DropdownMenuPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Content>
>(({ className, sideOffset = 4, ...props }, ref) => (
  <DropdownMenuPrimitive.Portal>
    <DropdownMenuPrimitive.Content
      ref={ref}
      sideOffset={sideOffset}
      className={cn(
        `z-50 p-1 max-h-[var(--radix-dropdown-menu-content-available-height)] min-w-[8rem]
        overflow-y-auto overflow-x-hidden
        rounded-sm border border-accessory-default
        bg-background-surface text-foreground shadow-md
        origin-[--radix-dropdown-menu-content-transform-origin]`,
        className,
      )}
      {...props}
    />
  </DropdownMenuPrimitive.Portal>
))
DropdownMenuContent.displayName = DropdownMenuPrimitive.Content.displayName

const DropdownMenuItem = React.forwardRef<
  React.ElementRef<typeof DropdownMenuPrimitive.Item>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Item> & {
    inset?: boolean
  }
>(({ className, inset, ...props }, ref) => (
  <DropdownMenuPrimitive.Item
    ref={ref}
    className={cn(
      `relative px-2 py-1.5 text-sm
      cursor-pointer hover:bg-background-base select-none 
      flex items-center gap-2 
      data-[disabled]:pointer-events-none data-[disabled]:opacity-disabled 
      [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0`,
      inset && 'pl-8',
      className,
    )}
    {...props}
  />
))
DropdownMenuItem.displayName = DropdownMenuPrimitive.Item.displayName

const DropdownMenuCheckboxItem = React.forwardRef<
  React.ElementRef<typeof DropdownMenuPrimitive.CheckboxItem>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.CheckboxItem>
>(({ className, children, checked, ...props }, ref) => (
  <DropdownMenuPrimitive.CheckboxItem
    ref={ref}
    // Pass `checked` on: Radix sets `aria-checked` from it. Until
    // 2026-12-04 it was only read for the icon, so every checkbox item
    // said "not checked" to a screen reader.
    {...(checked !== undefined ? { checked } : {})}
    className={cn(
      `relative flex items-center px-2 py-1.5 gap-2
      text-sm
      group hover:bg-background-base
      cursor-pointer select-none 
      data-[disabled]:pointer-events-none data-[disabled]:opacity-disabled`,
      className,
    )}
    {...props}
  >
    <span className="z-10 p-1 -m-1 bg-background-surface group-hover:bg-background-base">
      {checked ? (
        <Check className="h-4 w-4 text-foreground-emphasized" />
      ) : (
        <Square className="h-3.5 w-3.5 mr-0.5 text-foreground-muted" />
      )}
    </span>
    {children}
  </DropdownMenuPrimitive.CheckboxItem>
))
DropdownMenuCheckboxItem.displayName =
  DropdownMenuPrimitive.CheckboxItem.displayName

/**
 * An on/off choice inside a menu: the label, then a switch at the end of the
 * row (design guide *Patterns › List Toolbars*, *Sub-locations in the
 * list*). A Radix checkbox item underneath, so a screen reader hears a
 * `menuitemcheckbox` with its checked state; the switch is only a picture of
 * that state (`aria-hidden`). It uses the same colours as `Switch`. The menu
 * stays open after a press, so the person sees the switch move.
 */
const DropdownMenuSwitchItem = React.forwardRef<
  React.ElementRef<typeof DropdownMenuPrimitive.CheckboxItem>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.CheckboxItem>
>(({ className, children, checked, onSelect, ...props }, ref) => (
  <DropdownMenuPrimitive.CheckboxItem
    ref={ref}
    {...(checked !== undefined ? { checked } : {})}
    onSelect={(event) => {
      onSelect?.(event)
      event.preventDefault()
    }}
    className={cn(
      `relative flex items-center justify-between px-2 py-1.5 gap-4
      text-sm
      hover:bg-background-base
      cursor-pointer select-none
      data-[disabled]:pointer-events-none data-[disabled]:opacity-disabled`,
      className,
    )}
    {...props}
  >
    <span>{children}</span>
    <span
      aria-hidden="true"
      data-state={checked === true ? 'checked' : 'unchecked'}
      className={`h-6 w-11 rounded-full shrink-0
        inline-flex items-center border-2 border-transparent transition-colors
        data-[state=checked]:bg-importance-primary-background data-[state=unchecked]:bg-accessory-default`}
    >
      <span
        data-state={checked === true ? 'checked' : 'unchecked'}
        className={`block h-5 w-5 rounded-full
          bg-background-elevated shadow-md transition-transform
          data-[state=checked]:translate-x-5 data-[state=unchecked]:translate-x-0`}
      />
    </span>
  </DropdownMenuPrimitive.CheckboxItem>
))
DropdownMenuSwitchItem.displayName = 'DropdownMenuSwitchItem'

const DropdownMenuRadioItem = React.forwardRef<
  React.ElementRef<typeof DropdownMenuPrimitive.RadioItem>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.RadioItem>
>(({ className, children, ...props }, ref) => (
  <DropdownMenuPrimitive.RadioItem
    ref={ref}
    className={cn(
      `relative cursor-pointer hover:bg-background-base select-none
      flex gap-2 items-center px-2 py-1.5 text-sm
      data-[disabled]:pointer-events-none data-[disabled]:opacity-disabled`,
      className,
    )}
    {...props}
  >
    <span className="relative h-3.5 w-3.5 mr-0.5">
      <Circle className="h-3.5 w-3.5 stroke-current" />
      <DropdownMenuPrimitive.ItemIndicator className="absolute left-0.75 top-0.75">
        <Circle className="h-2 w-2 fill-current" />
      </DropdownMenuPrimitive.ItemIndicator>
    </span>
    {children}
  </DropdownMenuPrimitive.RadioItem>
))
DropdownMenuRadioItem.displayName = DropdownMenuPrimitive.RadioItem.displayName

const DropdownMenuLabel = React.forwardRef<
  React.ElementRef<typeof DropdownMenuPrimitive.Label>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Label> & {
    inset?: boolean
  }
>(({ className, inset, ...props }, ref) => (
  <DropdownMenuPrimitive.Label
    ref={ref}
    className={cn(
      'px-2 py-1.5 text-sm font-semibold',
      inset && 'pl-8',
      className,
    )}
    {...props}
  />
))
DropdownMenuLabel.displayName = DropdownMenuPrimitive.Label.displayName

const DropdownMenuSeparator = React.forwardRef<
  React.ElementRef<typeof DropdownMenuPrimitive.Separator>,
  React.ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Separator>
>(({ className, ...props }, ref) => (
  <DropdownMenuPrimitive.Separator
    ref={ref}
    className={cn('-mx-1 my-1 h-px bg-accessory-muted', className)}
    {...props}
  />
))
DropdownMenuSeparator.displayName = DropdownMenuPrimitive.Separator.displayName

const DropdownMenuShortcut = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLSpanElement>) => {
  return (
    <span
      className={cn('ml-auto text-xs tracking-widest opacity-60', className)}
      {...props}
    />
  )
}
DropdownMenuShortcut.displayName = 'DropdownMenuShortcut'

export {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuSwitchItem,
  DropdownMenuRadioItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuGroup,
  DropdownMenuPortal,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuRadioGroup,
}
