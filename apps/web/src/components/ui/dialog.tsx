'use client'

import * as DialogPrimitive from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import * as React from 'react'
import { useTranslation } from 'react-i18next'

import { useFormLocked } from '@/components/shared/FormLock'
import { ignoreEscapeWhileComposing } from '@/lib/submitShortcut'
import { cn } from '@/lib/utils'

const Dialog = DialogPrimitive.Root

const DialogTrigger = DialogPrimitive.Trigger

const DialogPortal = DialogPrimitive.Portal

const DialogClose = DialogPrimitive.Close

const DialogOverlay = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    className={cn(
      `fixed inset-0 z-50 
      bg-overlay`,
      className,
    )}
    {...props}
  />
))
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName

const DialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content>
>(
  (
    { className, children, onEscapeKeyDown, onInteractOutside, ...props },
    ref,
  ) => {
    // While the form saves, Escape and a click outside do nothing (design
    // guide, *Patterns › Forms*, *While a save runs*). A close from the
    // parent (`open` set to false) still works.
    const locked = useFormLocked()
    return (
      <DialogPortal>
        <DialogOverlay />
        <DialogPrimitive.Content
          ref={ref}
          className={cn(
            `fixed left-[50%] top-[50%] translate-x-[-50%] translate-y-[-50%] z-50 
        w-full max-w-lg 
        bg-background-surface shadow-lg`,
            className,
          )}
          {...props}
          // An Escape that ends an IME composition is the IME's: the layer stays
          // open (Radix hears Escape before the focused field does)
          onEscapeKeyDown={ignoreEscapeWhileComposing((event) => {
            if (locked) event.preventDefault()
            onEscapeKeyDown?.(event)
          })}
          onInteractOutside={(event) => {
            if (locked) event.preventDefault()
            onInteractOutside?.(event)
          }}
        >
          {children}
        </DialogPrimitive.Content>
      </DialogPortal>
    )
  },
)
DialogContent.displayName = DialogPrimitive.Content.displayName

const DialogHeader = ({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => {
  const { t } = useTranslation()
  const locked = useFormLocked()
  return (
    <div
      className={cn(
        'flex items-center border-b border-accessory-default px-4 py-3',
        className,
      )}
      {...props}
    >
      {children}
      <div className="flex-1" />
      <DialogPrimitive.Close
        disabled={locked}
        className="cursor-pointer rounded-sm p-2 -m-2 disabled:cursor-not-allowed disabled:opacity-disabled"
      >
        <X className="h-4 w-4" />
        <span className="sr-only">{t('common.close')}</span>
      </DialogPrimitive.Close>
    </div>
  )
}
DialogHeader.displayName = 'DialogHeader'

const DialogMain = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('mx-4 my-3', className)} {...props} />
)

const DialogFooter = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn('flex justify-between gap-2 m-4', className)} {...props} />
)
DialogFooter.displayName = 'DialogFooter'

const DialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn('font-semibold', className)}
    {...props}
  />
))
DialogTitle.displayName = DialogPrimitive.Title.displayName

const DialogDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description
    ref={ref}
    className={cn('text-sm text-foreground-muted', className)}
    {...props}
  />
))
DialogDescription.displayName = DialogPrimitive.Description.displayName

export {
  Dialog,
  DialogPortal,
  DialogOverlay,
  DialogClose,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogMain,
  DialogFooter,
  DialogTitle,
  DialogDescription,
}
