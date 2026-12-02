import type { Meta, StoryObj } from '@storybook/react'
import { useState } from 'react'
import { templateTagPlan } from '@/lib/templateTagCreate'
import { CreateTemplateTagsDialog } from './CreateTemplateTagsDialog'

// The REAL dialog, open on a real plan. The buttons write what happened in a
// line under it.
function Harness({
  plan,
  pending,
}: {
  plan: ReturnType<typeof templateTagPlan>
  pending?: boolean
}) {
  const [open, setOpen] = useState(true)
  const [result, setResult] = useState('nothing yet')
  return (
    <div className="p-4 space-y-2">
      <button type="button" onClick={() => setOpen(true)}>
        Open again
      </button>
      <p>Result: {result}</p>
      <CreateTemplateTagsDialog
        plan={open ? plan : null}
        pending={pending ?? false}
        onConfirm={() => {
          setResult('create')
          setOpen(false)
        }}
        onCancel={() => {
          setResult('left out')
          setOpen(false)
        }}
      />
    </div>
  )
}

const meta: Meta<typeof Harness> = {
  title: 'Components/Item/CreateTemplateTagsDialog',
  component: Harness,
}
export default meta
type Story = StoryObj<typeof Harness>

/** A household with no tags: Meat needs two parents and the Category type */
export const NeedsParentsAndType: Story = {
  args: { plan: templateTagPlan(['meat'], [], []) },
}

/** Only the chosen tags: their type and parents are already there */
export const OnlyChosenTags: Story = {
  args: {
    plan: templateTagPlan(
      ['frozen', 'refrigerated'],
      [],
      [{ id: 'type-pres', name: '', names: { en: 'Preservation' } }],
    ),
  },
}

/** The creates are running */
export const Creating: Story = {
  args: { plan: templateTagPlan(['frozen'], [], []), pending: true },
}
