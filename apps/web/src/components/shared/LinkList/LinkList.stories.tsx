import type { Meta, StoryObj } from '@storybook/react'
import { LinkList } from '.'

const meta = {
  title: 'Components/Shared/LinkList',
  component: LinkList,
  parameters: { layout: 'padded' },
  decorators: [
    (Story) => (
      <div className="w-80 border border-accessory-default p-3">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof LinkList>

export default meta
type Story = StoryObj<typeof meta>

// A vendor with four kinds of links (one a map link), one with a custom title.
export const VendorLinks: Story = {
  args: {
    name: 'Costco',
    links: [
      { url: 'https://www.costco.com.tw/', kind: 'online-shop' },
      { url: 'https://www.costco.com.tw/store-finder', kind: 'store-list' },
      { url: 'https://maps.app.goo.gl/AbC123xyz', kind: 'map' },
      {
        url: 'https://www.costco.com.tw/flyer',
        kind: 'website',
        title: 'Weekly flyer',
      },
    ],
  },
}

// A kind this version of the app does not know, and an address that is not
// https (hand-edited data): "Other site", and the address as plain text.
export const OtherAndPlainText: Story = {
  args: {
    name: 'Corner shop',
    links: [
      { url: 'https://corner.example/', kind: 'delivery' },
      { url: 'http://corner.example/old', kind: 'website' },
    ],
  },
}

// A very long address is not shown: the kind is the link, and the host shows
// under it. A long title wraps; the page never scrolls sideways.
export const LongAddress: Story = {
  args: {
    name: 'Costco',
    links: [
      {
        url: 'https://www.costco.com.tw/c/Food-Beverages/Rice-Noodles-Grains/very-long-path-that-goes-on-and-on?utm_source=notes&utm_medium=app',
        kind: 'online-shop',
      },
    ],
  },
}

// Built-in sources of a nutrient (the nutrient and effect pages): each link
// says what it is about, then the address, then the page's own title.
export const BuiltInSources: Story = {
  args: {
    name: 'EPA and DHA',
    entity: 'item',
    builtInTitles: true,
    links: [
      { url: 'https://pubmed.ncbi.nlm.nih.gov/24505395/' },
      { url: 'https://fdc.nal.usda.gov/' },
      { url: 'https://fdc.nal.usda.gov/', title: 'Where our dietitian looked' },
    ],
  },
}
