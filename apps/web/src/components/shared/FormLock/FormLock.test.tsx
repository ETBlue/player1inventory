import { act, render, screen } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { DescriptionField } from '@/components/shared/DescriptionField'
import { TopBarSaveButton } from '@/components/shared/TopBarSaveButton'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogMain,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { FormLockProvider, useFormLock, useFormLocked } from './FormLock'

/** A save that never settles: the form stays locked. */
const never = () => new Promise<void>(() => {})

/** A save the test settles by hand. */
function deferred() {
  let resolve: () => void = () => {}
  let reject: (e: unknown) => void = () => {}
  const promise = new Promise<void>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function DemoFields() {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  return (
    <>
      <Label htmlFor="name">Name</Label>
      <Input id="name" value={name} onChange={(e) => setName(e.target.value)} />
      <DescriptionField
        id="description"
        value={description}
        onChange={setDescription}
      />
      <Switch aria-label="Active" />
      <Select defaultValue="pack">
        <SelectTrigger aria-label="Unit">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="pack">pack</SelectItem>
          <SelectItem value="bottle">bottle</SelectItem>
        </SelectContent>
      </Select>
      <Checkbox aria-label="Favourite" />
    </>
  )
}

/** One form with the lock, as a form of the app would use it. */
function DemoForm({
  onSave,
  onError = () => {},
}: {
  onSave: () => Promise<unknown>
  onError?: (e: unknown) => void
}) {
  const lock = useFormLock()
  return (
    <FormLockProvider lock={lock}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          lock.run(onSave).catch(onError)
        }}
      >
        <DemoFields />
        <Button type="button" variant="neutral-outline">
          Cancel
        </Button>
        <Button type="submit" isLoading={lock.locked}>
          Save
        </Button>
      </form>
    </FormLockProvider>
  )
}

/** The same form in a dialog: the provider sits AROUND the `Dialog`. */
function DemoDialog({
  onSave,
  onOpenChange,
}: {
  onSave: () => Promise<unknown>
  onOpenChange: (open: boolean) => void
}) {
  const lock = useFormLock()
  return (
    <FormLockProvider lock={lock}>
      <Dialog open onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit item</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              lock.run(onSave).catch(() => {})
            }}
          >
            <DialogMain>
              <DemoFields />
            </DialogMain>
            <DialogFooter>
              <Button type="submit" isLoading={lock.locked}>
                Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </FormLockProvider>
  )
}

describe('FormLock', () => {
  it('user sees the fields read only from the moment they press Save', async () => {
    const user = userEvent.setup()
    // Given a form whose save never settles
    render(<DemoForm onSave={never} />)
    const name = screen.getByRole('textbox', { name: 'Name' })
    await user.type(name, 'Milk')

    // When the user presses Save
    await user.click(screen.getByRole('button', { name: 'Save' }))

    // Then the text fields are read only and dimmed, not disabled
    expect(name).toHaveAttribute('readonly')
    expect(name).not.toBeDisabled()
    expect(name).toHaveAttribute('data-locked')
    expect(name).toHaveValue('Milk')
    const description = screen.getByRole('textbox', { name: 'Description' })
    expect(description).toHaveAttribute('readonly')
    expect(description).toHaveAttribute('data-locked')
    // And the description keeps its normal layout (no read-only hint line)
    expect(screen.getByText('0 / 1000')).toBeInTheDocument()
    // And the other parts are disabled
    expect(screen.getByRole('switch', { name: 'Active' })).toBeDisabled()
    expect(screen.getByRole('checkbox', { name: 'Favourite' })).toBeDisabled()
    expect(screen.getByRole('combobox', { name: 'Unit' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    // And Save spins
    const save = screen.getByRole('button', { name: 'Save' })
    expect(save).toBeDisabled()
    expect(save.querySelector('.animate-spin')).not.toBeNull()
  })

  it('user keeps the focus in the field when Enter saves', async () => {
    const user = userEvent.setup()
    // Given a form whose save never settles, with the focus in Name
    render(<DemoForm onSave={never} />)
    const name = screen.getByRole('textbox', { name: 'Name' })
    await user.type(name, 'Milk')

    // When the user presses Enter
    await user.keyboard('{Enter}')

    // Then the field is read only and keeps the focus
    expect(name).toHaveAttribute('readonly')
    expect(name).toHaveFocus()

    // And typing changes nothing
    await user.keyboard('xyz')
    expect(name).toHaveValue('Milk')
  })

  it('a second press while locked does not run a second save', async () => {
    // Given a lock whose first save is still running
    const onSave = vi.fn(never)
    let lock: ReturnType<typeof useFormLock> | undefined
    function Probe() {
      lock = useFormLock()
      return null
    }
    render(<Probe />)

    // When run is called twice in the same task (two Enters before React draws)
    let second: Promise<unknown> | undefined
    act(() => {
      lock?.run(onSave)
      second = lock?.run(onSave)
    })

    // Then the save runs once, and the second call returns undefined at once
    expect(onSave).toHaveBeenCalledTimes(1)
    await expect(second).resolves.toBeUndefined()
  })

  it('user whose save is refused gets the field back, with the text and the focus', async () => {
    const user = userEvent.setup()
    // Given a form whose save the test refuses
    const save = deferred()
    const onError = vi.fn()
    render(<DemoForm onSave={() => save.promise} onError={onError} />)
    const name = screen.getByRole('textbox', { name: 'Name' })
    await user.type(name, 'Milk')
    await user.keyboard('{Enter}')
    expect(name).toHaveAttribute('readonly')

    // When the save is refused
    await act(async () => {
      save.reject(new Error('refused'))
      await save.promise.catch(() => {})
    })

    // Then the error reaches the form, and the form unlocks
    expect(onError).toHaveBeenCalledTimes(1)
    expect(name).not.toHaveAttribute('readonly')
    expect(name).not.toHaveAttribute('data-locked')
    expect(screen.getByRole('switch', { name: 'Active' })).toBeEnabled()
    // And the text and the focus are kept
    expect(name).toHaveValue('Milk')
    expect(name).toHaveFocus()
    await user.keyboard('!')
    expect(name).toHaveValue('Milk!')
  })

  it('user gets the focus back on Save when it fell to the page body', async () => {
    const user = userEvent.setup()
    // Given a form whose save the test refuses, saved with a click on Save
    const save = deferred()
    render(<DemoForm onSave={() => save.promise} />)
    const button = screen.getByRole('button', { name: 'Save' })
    await user.click(button)
    expect(button).toHaveFocus()
    // And the focus fell to the page body, as a browser does when the
    // focused Save turns disabled. jsdom does not, and its blur() skips a
    // disabled button, so the test drops the focus through a removed field.
    act(() => {
      const spare = document.createElement('input')
      document.body.appendChild(spare)
      spare.focus()
      spare.remove()
    })
    expect(document.body).toHaveFocus()

    // When the save is refused
    await act(async () => {
      save.reject(new Error('refused'))
      await save.promise.catch(() => {})
    })

    // Then the focus is back on Save
    expect(screen.getByRole('button', { name: 'Save' })).toHaveFocus()
  })

  it('Escape and the close button do nothing while a dialog form is locked', async () => {
    const user = userEvent.setup()
    // Given a dialog form whose save never settles
    const onOpenChange = vi.fn()
    render(<DemoDialog onSave={never} onOpenChange={onOpenChange} />)
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Milk')
    await user.keyboard('{Enter}')

    // When the user presses Escape and tries the close button
    await user.keyboard('{Escape}')
    const close = screen.getByRole('button', { name: 'Close' })
    expect(close).toBeDisabled()
    await user.click(close)

    // Then the dialog stays open
    expect(onOpenChange).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('Escape still closes the dialog when no save runs', async () => {
    const user = userEvent.setup()
    // Given a dialog form at rest
    const onOpenChange = vi.fn()
    render(<DemoDialog onSave={never} onOpenChange={onOpenChange} />)

    // When the user presses Escape
    await user.keyboard('{Escape}')

    // Then the dialog asks to close
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('a part outside a provider is never locked', () => {
    let locked: boolean | undefined
    function Probe() {
      locked = useFormLocked()
      return <Input aria-label="Alone" />
    }
    render(<Probe />)
    expect(locked).toBe(false)
    expect(screen.getByRole('textbox', { name: 'Alone' })).not.toHaveAttribute(
      'readonly',
    )
  })

  it('a caller that sets readOnly itself keeps it after the lock ends', async () => {
    const user = userEvent.setup()
    // Given a form with a field the caller makes read only
    function Form() {
      const lock = useFormLock()
      return (
        <FormLockProvider lock={lock}>
          <Input aria-label="Fixed" readOnly value="x" />
          <Button onClick={() => lock.run(async () => {})}>Save</Button>
        </FormLockProvider>
      )
    }
    render(<Form />)

    // When a save runs and ends
    await user.click(screen.getByRole('button', { name: 'Save' }))

    // Then the field is still read only, but not dimmed
    const fixed = screen.getByRole('textbox', { name: 'Fixed' })
    expect(fixed).toHaveAttribute('readonly')
    expect(fixed).not.toHaveAttribute('data-locked')
  })

  it('a Save rendered in a portal is locked too', async () => {
    const user = userEvent.setup()
    // Given a page whose Save is portalled into a top bar outside the form
    const slot = document.createElement('div')
    document.body.appendChild(slot)
    function Page() {
      const lock = useFormLock()
      return (
        <FormLockProvider lock={lock}>
          <TopBarSaveButton
            saveSlot={slot}
            onClick={() => lock.run(never)}
            disabled={false}
            isLoading={false}
          />
          <Button variant="neutral-outline">Cancel</Button>
        </FormLockProvider>
      )
    }
    render(<Page />)

    // When the user presses Save
    await user.click(screen.getByRole('button', { name: 'Save' }))

    // Then the portalled Save is disabled, and Cancel too
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    slot.remove()
  })
})
