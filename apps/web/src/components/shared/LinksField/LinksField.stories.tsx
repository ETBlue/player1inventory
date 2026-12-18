import type { Meta, StoryObj } from '@storybook/react'
import { useState } from 'react'
import type { Link } from '@/types'
import { LinksField } from '.'

// A wrapper that keeps the value, so the field can be edited. It mounts the
// real component.
function Controlled({
  initial,
  entity,
  readOnly,
}: {
  initial: Link[]
  entity: 'item' | 'vendor'
  readOnly?: boolean
}) {
  const [value, setValue] = useState<Link[]>(initial)
  return (
    <div className="max-w-md">
      <LinksField
        id="links"
        entity={entity}
        value={value}
        onChange={setValue}
        readOnly={readOnly}
      />
    </div>
  )
}

const meta = {
  title: 'Components/Shared/LinksField',
  component: Controlled,
  parameters: { layout: 'padded' },
} satisfies Meta<typeof Controlled>

export default meta
type Story = StoryObj<typeof meta>

// An item with no link yet.
export const ItemEmpty: Story = { args: { entity: 'item', initial: [] } }

// An item with a FoodData Central link and a Wikidata link: each kind
// dropdown shows the source read from the address.
export const ItemTwoLinks: Story = {
  args: {
    entity: 'item',
    initial: [
      { url: 'https://fdc.nal.usda.gov/food-details/746782/nutrients' },
      { url: 'https://www.wikidata.org/wiki/Q8495' },
    ],
  },
}

// A Custom link (the dropdown says Custom, the title is in row 1) and a
// Wikidata link. Plan PR L2d.
export const ItemCustomTitle: Story = {
  args: {
    entity: 'item',
    initial: [
      {
        url: 'https://fdc.nal.usda.gov/food-details/746782/nutrients',
        title: 'Whole milk, per 100 g',
      },
      { url: 'https://www.wikidata.org/wiki/Q8495' },
    ],
  },
}

// A title of 93 characters: the counter shows from 80. Type 8 more to see the
// error.
export const TitleNearLimit: Story = {
  args: {
    entity: 'item',
    initial: [
      {
        url: 'https://www.wikidata.org/wiki/Q8495',
        title:
          'Label photo of the 1 L carton from the Taipei store, taken in March, with the nutrition table',
      },
    ],
  },
}

// A typed address that is not https://, and the same address twice.
export const ItemWithErrors: Story = {
  args: {
    entity: 'item',
    initial: [
      { url: 'http://www.wikidata.org/wiki/Q8495' },
      { url: 'https://world.openfoodfacts.org/product/1' },
      { url: 'https://world.openfoodfacts.org/product/1' },
    ],
  },
}

// A vendor link just set to Custom: the title is blank, so an error shows
// and Save would be off. Its stored kind (Online shop) is kept.
export const VendorCustomBlank: Story = {
  args: {
    entity: 'vendor',
    initial: [
      { url: 'https://www.costco.com.tw/', kind: 'website' },
      {
        url: 'https://www.costco.com.tw/c/hot-buys',
        kind: 'online-shop',
        title: '',
      },
    ],
  },
}

// A vendor with one link of each kind.
export const VendorThreeKinds: Story = {
  args: {
    entity: 'vendor',
    initial: [
      { url: 'https://www.costco.com.tw/', kind: 'website' },
      { url: 'https://www.costco.com.tw/c/hot-buys', kind: 'online-shop' },
      { url: 'https://www.costco.com.tw/store-finder', kind: 'store-list' },
    ],
  },
}

// A vendor with a map link: the place of one store on Google Maps (vendor
// links plan V2a). A map address pasted into a new Website row picks Map.
export const VendorWithMap: Story = {
  args: {
    entity: 'vendor',
    initial: [
      { url: 'https://www.costco.com.tw/', kind: 'website' },
      { url: 'https://maps.app.goo.gl/AbC123xyz', kind: 'map' },
    ],
  },
}

// A kind a newer app added: listed under "Other links" and kept.
export const VendorOtherLinks: Story = {
  args: {
    entity: 'vendor',
    initial: [
      { url: 'https://www.pxmart.com.tw/', kind: 'website' },
      { url: 'https://example.com/px-coupons', kind: 'coupon-page' },
    ],
  },
}

// A household member: the links can be read and opened, not changed. Row 1
// of a Custom link is its title, as text; of the others, the kind. Row 2 is
// the address as a real link; a long one wraps (owner review of #620).
export const ReadOnly: Story = {
  args: {
    entity: 'vendor',
    readOnly: true,
    initial: [
      {
        url: 'https://www.costco.com.tw/',
        kind: 'website',
        title: 'Taiwan site',
      },
      { url: 'https://www.costco.com.tw/store-finder', kind: 'store-list' },
      {
        url: 'https://www.costco.com.tw/c/hot-buys/weekly-offers-for-members-only?region=north&sort=price-asc',
        kind: 'online-shop',
      },
    ],
  },
}

// A household member reads an item's links: the title (or the source), the
// address, then the source or host in small text (owner review of #664).
export const ItemReadOnly: Story = {
  args: {
    entity: 'item',
    readOnly: true,
    initial: [
      {
        url: 'https://fdc.nal.usda.gov/food-details/171287/nutrients',
        title: 'Nutrients of plain yogurt',
      },
      { url: 'https://pubmed.ncbi.nlm.nih.gov/32443748/' },
      { url: 'https://www.wikidata.org/wiki/Q133536' },
    ],
  },
}
