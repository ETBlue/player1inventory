import type { Meta, StoryObj } from '@storybook/react'
import { useState } from 'react'
import { screen, userEvent } from 'storybook/test'
import { DescriptionField } from '@/components/shared/DescriptionField'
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
import { FormLockProvider, useFormLock } from '.'

// The REAL shared parts under the REAL lock. The save is made up: it never
// settles (Locked), or it is refused after a second (Refused). Demo data only.

type Save = 'never' | 'refuse'

function runSave(save: Save): Promise<void> {
  if (save === 'never') return new Promise(() => {})
  return new Promise((_, reject) =>
    setTimeout(() => reject(new Error('refused')), 1000),
  )
}

function Fields() {
  const [name, setName] = useState('Oat milk')
  const [description, setDescription] = useState('The one without sugar.')
  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <Label htmlFor="lock-name">Name</Label>
        <Input
          id="lock-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </div>
      <DescriptionField
        id="lock-description"
        value={description}
        onChange={setDescription}
      />
      <div className="flex items-center gap-2">
        <Switch id="lock-active" defaultChecked />
        <Label htmlFor="lock-active">Active at Home</Label>
      </div>
      <div className="space-y-1">
        <Label htmlFor="lock-unit">Package unit</Label>
        <Select defaultValue="bottle">
          <SelectTrigger id="lock-unit">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="bottle">bottle</SelectItem>
            <SelectItem value="pack">pack</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="flex items-center gap-2">
        <Checkbox id="lock-fav" />
        <Label htmlFor="lock-fav">Favourite</Label>
      </div>
    </div>
  )
}

function PageForm({ save }: { save: Save }) {
  const lock = useFormLock()
  const [refused, setRefused] = useState(false)
  return (
    <FormLockProvider lock={lock}>
      <form
        className="max-w-md space-y-4 p-4"
        onSubmit={(e) => {
          e.preventDefault()
          setRefused(false)
          lock.run(() => runSave(save)).catch(() => setRefused(true))
        }}
      >
        <Fields />
        <div className="flex justify-between gap-2">
          <Button type="button" variant="neutral-outline">
            Cancel
          </Button>
          <Button type="submit" isLoading={lock.locked}>
            Save
          </Button>
        </div>
        {refused && (
          <p role="alert" className="text-sm text-foreground-muted">
            The save was refused. The form is open again.
          </p>
        )}
      </form>
    </FormLockProvider>
  )
}

function DialogForm({ save }: { save: Save }) {
  const lock = useFormLock()
  return (
    <FormLockProvider lock={lock}>
      <Dialog open>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit item</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              lock.run(() => runSave(save)).catch(() => {})
            }}
          >
            <DialogMain>
              <Fields />
            </DialogMain>
            <DialogFooter>
              <Button type="button" variant="neutral-outline">
                Cancel
              </Button>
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

function FormLockDemo({ save, inDialog }: { save: Save; inDialog: boolean }) {
  return inDialog ? <DialogForm save={save} /> : <PageForm save={save} />
}

const meta = {
  title: 'Components/Shared/FormLock',
  component: FormLockDemo,
  args: { save: 'never', inDialog: false },
} satisfies Meta<typeof FormLockDemo>

export default meta
type Story = StoryObj<typeof meta>

const pressSave = async () => {
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Save' }))
}

/** A form at rest: every part works. */
export const AtRest: Story = {}

/**
 * Save was pressed and the save never settles: the text fields are read only
 * and dimmed (their text keeps its colour), every other part is off, and Save
 * spins.
 */
export const Locked: Story = { play: pressSave }

/** The same, in a dialog: Escape, the ✕ and a click outside do nothing. */
export const LockedInDialog: Story = {
  args: { inDialog: true },
  play: pressSave,
}

/** The save is refused after a second: the form opens again, text kept. */
export const Refused: Story = {
  args: { save: 'refuse' },
  play: pressSave,
}
