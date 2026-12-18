import type { Meta, StoryObj } from '@storybook/react'
import { SourceList } from '.'

const meta = {
  title: 'Components/Reference/SourceList',
  component: SourceList,
  parameters: { layout: 'padded' },
} satisfies Meta<typeof SourceList>

export default meta
type Story = StoryObj<typeof meta>

// The sources of EPA and DHA → inflammation, folded: "3 sources"
export const ThreeSources: Story = {
  args: {
    name: 'EPA and DHA',
    links: [
      { url: 'https://pubmed.ncbi.nlm.nih.gov/24505395/' },
      { url: 'https://pubmed.ncbi.nlm.nih.gov/35914448/' },
      { url: 'https://pubmed.ncbi.nlm.nih.gov/24585498/' },
    ],
  },
}

// The source of one limit: the same rule, "1 source"
export const OneSource: Story = {
  args: {
    name: '"Contains" limit',
    links: [
      {
        url: 'https://www.fda.gov.tw/tc/includes/GetFile.ashx?id=f638466352067586963',
      },
    ],
  },
}
