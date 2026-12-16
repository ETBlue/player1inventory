import type { Meta, StoryObj } from '@storybook/react'
import { CALCIUM_VERSION, nutrientView } from '@/test/referenceFixtures'
import { ReferenceCompare } from '.'

const meta = {
  title: 'Components/Reference/ReferenceCompare',
  component: ReferenceCompare,
  parameters: { layout: 'padded' },
} satisfies Meta<typeof ReferenceCompare>

export default meta
type Story = StoryObj<typeof meta>

// A household version of calcium: other names and its own description
export const HouseholdVersion: Story = {
  args: { row: nutrientView('b:calcium', [CALCIUM_VERSION]) },
}

// A household version with only new source links
export const NewSources: Story = {
  args: {
    row: nutrientView('b:calcium', [
      {
        kind: 'nutrient',
        key: 'calcium',
        data: {
          links: [{ url: 'https://pubmed.ncbi.nlm.nih.gov/12345678/' }],
        },
        baseRev: 1,
      },
    ]),
  },
}

// A built-in row: nothing to compare, so nothing renders
export const BuiltInOnly: Story = { args: { row: nutrientView('b:calcium') } }
