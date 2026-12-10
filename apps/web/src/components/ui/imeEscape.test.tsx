import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from './alert-dialog'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './dialog'
import { Popover, PopoverContent, PopoverTrigger } from './popover'

// An Escape pressed while an input method (Zhuyin, Pinyin) composes only
// cancels the composition. Radix listens for Escape on the document, before
// the field, so the `components/ui` wrappers must keep it from closing the
// layer (bug doc 2026-12-10, IME Escape and search).

// The two ways a browser marks that key: `isComposing` (Chrome, Firefox),
// and `keyCode` 229 with no `isComposing` (Safari, for the key that ends it).
const COMPOSING_ESCAPES = [
  { name: 'isComposing', init: { key: 'Escape', isComposing: true } },
  { name: 'keyCode 229', init: { key: 'Escape', keyCode: 229 } },
] as const

function DialogWithField({
  onEscapeKeyDown,
}: {
  onEscapeKeyDown?: (event: KeyboardEvent) => void
}) {
  const [open, setOpen] = useState(true)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        {...(onEscapeKeyDown ? { onEscapeKeyDown } : {})}
        aria-describedby={undefined}
      >
        {/* The header every app dialog has, so a wrapper bug in it shows */}
        <DialogHeader>
          <DialogTitle>Add item</DialogTitle>
        </DialogHeader>
        <DialogDescription>Type a name</DialogDescription>
        <input aria-label="Name" />
      </DialogContent>
    </Dialog>
  )
}

function AlertDialogWithField() {
  const [open, setOpen] = useState(true)
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogContent>
        <AlertDialogTitle>Clear household</AlertDialogTitle>
        <AlertDialogDescription>Type the name</AlertDialogDescription>
        <input aria-label="Name" />
      </AlertDialogContent>
    </AlertDialog>
  )
}

function PopoverWithField() {
  const [open, setOpen] = useState(true)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger>Shelves</PopoverTrigger>
      <PopoverContent aria-label="Shelves list">
        <input aria-label="Name" />
      </PopoverContent>
    </Popover>
  )
}

const LAYERS = [
  { name: 'Dialog', role: 'dialog', Component: DialogWithField },
  { name: 'AlertDialog', role: 'alertdialog', Component: AlertDialogWithField },
  { name: 'Popover', role: 'dialog', Component: PopoverWithField },
] as const

describe('an Escape during an IME composition does not close a layer', () => {
  for (const { name, role, Component } of LAYERS) {
    for (const imeKey of COMPOSING_ESCAPES) {
      it(`user can cancel a composition in a ${name} field with Escape (${imeKey.name})`, () => {
        // Given a field in an open layer, with an IME composing in it
        render(<Component />)
        const field = screen.getByRole('textbox', { name: 'Name' })
        field.focus()

        // When Escape ends the composition
        fireEvent.keyDown(field, imeKey.init)

        // Then the layer stays open
        expect(screen.getByRole(role)).toBeInTheDocument()
      })
    }

    it(`a plain Escape still closes the ${name}`, () => {
      // A negative control: without it, a wrapper that never closes passes
      render(<Component />)
      const field = screen.getByRole('textbox', { name: 'Name' })
      field.focus()

      fireEvent.keyDown(field, { key: 'Escape' })

      expect(screen.queryByRole(role)).not.toBeInTheDocument()
    })
  }

  it("a dialog's own onEscapeKeyDown gets a plain Escape, not a composing one", () => {
    // Given a dialog with its own Escape handler (the quick edit dialog asks
    // about unsaved changes there)
    const own = vi.fn((event: KeyboardEvent) => event.preventDefault())
    render(<DialogWithField onEscapeKeyDown={own} />)
    const field = screen.getByRole('textbox', { name: 'Name' })
    field.focus()

    // When an IME Escape comes, then a plain one
    fireEvent.keyDown(field, { key: 'Escape', isComposing: true })
    expect(own).not.toHaveBeenCalled()
    fireEvent.keyDown(field, { key: 'Escape' })

    // Then only the plain one reaches the handler (which keeps it open)
    expect(own).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })
})
