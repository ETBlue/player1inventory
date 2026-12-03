import type { Meta, StoryObj } from '@storybook/react'
import { useState } from 'react'
import { screen, userEvent } from 'storybook/test'
import type { LocalizedNames } from '@/types'
import { AddNameDialog } from '.'

// The item Tags tab's New Tag dialog with its template list: the caller
// keeps the text and the picked map (template fill form task F.7)
function TemplateHarness() {
  const [name, setName] = useState('')
  const [names, setNames] = useState<LocalizedNames>({})
  return (
    <AddNameDialog
      open={true}
      title="Add Tag"
      submitLabel="Add Tag"
      name={name}
      inputClassName="capitalize"
      onNameChange={setName}
      onAdd={() => {}}
      onClose={() => {}}
      templateSuggestions={{ kind: 'tag', names, onNamesChange: setNames }}
    />
  )
}

const meta: Meta<typeof AddNameDialog> = {
  title: 'Components/Shared/AddNameDialog',
  component: AddNameDialog,
}

export default meta
type Story = StoryObj<typeof AddNameDialog>

export const AddTag: Story = {
  render: () => (
    <AddNameDialog
      open={true}
      title="Add Tag"
      submitLabel="Add Tag"
      name=""
      placeholder="e.g., Dairy, Frozen"
      inputClassName="capitalize"
      onNameChange={() => {}}
      onAdd={() => {}}
      onClose={() => {}}
    />
  ),
}

export const AddVendor: Story = {
  render: () => (
    <AddNameDialog
      open={true}
      title="New Vendor"
      submitLabel="Add Vendor"
      name=""
      placeholder="e.g., Costco, iHerb"
      onNameChange={() => {}}
      onAdd={() => {}}
      onClose={() => {}}
    />
  ),
}

export const WithError: Story = {
  render: () => (
    <AddNameDialog
      open={true}
      title="Add Tag"
      submitLabel="Add Tag"
      name=""
      placeholder="e.g., Dairy, Frozen"
      inputClassName="capitalize"
      onNameChange={() => {}}
      onAdd={() => {}}
      onClose={() => {}}
    />
  ),
}

export const AddRecipe: Story = {
  render: () => (
    <AddNameDialog
      open={true}
      title="New Recipe"
      submitLabel="Add Recipe"
      name=""
      placeholder="e.g., Pasta Sauce, Smoothie"
      inputClassName="capitalize"
      onNameChange={() => {}}
      onAdd={() => {}}
      onClose={() => {}}
    />
  ),
}

export const WithPending: Story = {
  render: () => (
    <AddNameDialog
      open={true}
      title="Add Tag"
      submitLabel="Add Tag"
      name="Dairy"
      isPending={true}
      onNameChange={() => {}}
      onAdd={() => {}}
      onClose={() => {}}
    />
  ),
}

// Template fill form task F.7: after a pick the name holds the template, and
// the Other languages fold is on and open with the TW name (T12)
export const AfterTemplatePick: Story = {
  render: () => <TemplateHarness />,
  play: async () => {
    const user = userEvent.setup()
    await user.type(
      await screen.findByRole('combobox', { name: /^name$/i }),
      '冷凍',
    )
    await user.click(
      await screen.findByRole('option', { name: 'Frozen · 冷凍' }),
    )
  },
}
