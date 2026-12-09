import type { Meta, StoryObj } from '@storybook/react'
import { useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import { DialogFooter } from '@/components/ui/dialog'
import { DialogSaveButton } from '.'

type Args = { disabled: boolean; isLoading: boolean }

// A stand-in for a dialog: a form in the body, and a footer with Cancel and
// the slot the real button portals into, the way the tag dialogs render it.
function InDialogFooter({ disabled, isLoading }: Args) {
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  const formId = useId()
  return (
    <div className="max-w-sm rounded-sm border border-accessory-default bg-background-surface">
      <form id={formId} className="p-4" onSubmit={(e) => e.preventDefault()}>
        <label className="block text-sm" htmlFor={`${formId}-name`}>
          Name
        </label>
        <input
          id={`${formId}-name`}
          className="w-full border border-accessory-default px-2"
          defaultValue="Category"
        />
        <DialogSaveButton
          footerSlot={slot}
          form={formId}
          disabled={disabled}
          isLoading={isLoading}
        />
      </form>
      <DialogFooter>
        <Button type="button" variant="neutral-outline">
          Cancel
        </Button>
        <div ref={setSlot} className="contents" />
      </DialogFooter>
    </div>
  )
}

const meta: Meta<typeof InDialogFooter> = {
  title: 'Components/Shared/DialogSaveButton',
  component: InDialogFooter,
  args: { disabled: false, isLoading: false },
}

export default meta
type Story = StoryObj<typeof InDialogFooter>

/** Something changed: Save is on, at the right of the footer. */
export const Dirty: Story = {}

/** Nothing changed, or a field has an error: Save is off. */
export const Clean: Story = { args: { disabled: true } }

/** A save is running. */
export const Saving: Story = { args: { disabled: true, isLoading: true } }
