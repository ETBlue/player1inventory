import type { Meta, StoryObj } from '@storybook/react'
import { useState } from 'react'
import { fn } from 'storybook/test'
import { LocationNameField } from './LocationNameField'

const meta: Meta<typeof LocationNameField> = {
  title: 'Components/Location/LocationNameField',
  component: LocationNameField,
  parameters: { layout: 'fullscreen' },
  args: { id: 'location-name', onSubmit: fn(), onChange: fn() },
}

export default meta
type Story = StoryObj<typeof LocationNameField>

/** The stored name, with its own casing ("my Garage", never "My Garage"). */
export const StoredName: Story = {
  args: { value: 'my Garage' },
  render: (args) => <Typable {...args} />,
}

/** The real field, with the value kept here so a person can type. */
function Typable(props: React.ComponentProps<typeof LocationNameField>) {
  const [value, setValue] = useState(props.value)
  return <LocationNameField {...props} value={value} onChange={setValue} />
}

/** An empty name: the field says it is required. */
export const EmptyName: Story = {
  args: { value: '', error: 'This field is required.' },
}

/** A TW Mandarin name. */
export const TaiwaneseName: Story = {
  args: { value: '老家倉庫' },
}

/**
 * For a person who may not rename the location (a participant, a viewer, a
 * household owner with no role there): the name, read only, with no
 * placeholder (design guide, *Read only, never hidden*).
 */
export const ReadOnly: Story = {
  args: { value: 'my Garage', readOnly: true },
}
