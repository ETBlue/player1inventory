import type { Meta, StoryObj } from '@storybook/react'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from './command'

const meta: Meta<typeof Command> = {
  title: 'UI Library/Command',
  component: Command,
  decorators: [
    (Story) => (
      <div className="w-72 rounded-sm border border-accessory-default bg-background-surface p-1">
        <Story />
      </div>
    ),
  ],
}

export default meta
type Story = StoryObj<typeof Command>

export const Default: Story = {
  render: () => (
    <Command label="Fruits">
      <CommandInput placeholder="Search fruits" />
      <CommandList>
        <CommandEmpty>No match</CommandEmpty>
        <CommandItem value="apple">Apple</CommandItem>
        <CommandItem value="banana">Banana</CommandItem>
        <CommandItem value="cherry">Cherry</CommandItem>
      </CommandList>
    </Command>
  ),
}

export const WithGroups: Story = {
  render: () => (
    <Command label="Tags">
      <CommandInput placeholder="Search tags" />
      <CommandList>
        <CommandGroup heading="Category">
          <CommandItem value="dairy">Dairy</CommandItem>
          <CommandItem value="fruit">Fruit</CommandItem>
        </CommandGroup>
        <CommandGroup heading="Storage">
          <CommandItem value="fridge">Fridge</CommandItem>
        </CommandGroup>
      </CommandList>
    </Command>
  ),
}
