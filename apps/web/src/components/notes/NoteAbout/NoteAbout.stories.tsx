import type { Meta, StoryObj } from '@storybook/react'
import type { ComponentProps } from 'react'
import { useTranslation } from 'react-i18next'
import { cartAboutOf } from '@/lib/noteAbout'
import { NoteAbout } from '.'

const meta = {
  title: 'Components/Notes/NoteAbout',
  component: NoteAbout,
  parameters: { layout: 'padded' },
  decorators: [
    (Story) => (
      <div className="w-80 bg-background-surface p-3">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof NoteAbout>

export default meta
type Story = StoryObj<typeof meta>

// A vendor: a short description and three links.
export const VendorWithLinks: Story = {
  args: {
    kind: 'vendor',
    about: {
      placeName: 'Costco',
      description: 'Bring the membership card. Parking is easier before 10 am.',
      links: [
        { url: 'https://www.costco.com.tw/', kind: 'online-shop' },
        { url: 'https://www.costco.com.tw/store-finder', kind: 'store-list' },
        {
          url: 'https://www.costco.com.tw/flyer',
          kind: 'website',
          title: 'Weekly flyer',
        },
      ],
    },
  },
}

// A cart (Costco at one location) with the branch and its map link: a
// read-only map link shows "Map", never its address (vendor links plan V2a).
// The heading comes from `cartAboutOf`, so it is translated.
function CartAbout(args: ComponentProps<typeof NoteAbout>) {
  const { t } = useTranslation()
  const about = cartAboutOf(
    {
      description: 'The Neihu branch. Park on level 2.',
      links: [{ url: 'https://maps.app.goo.gl/AbC123xyz', kind: 'map' }],
    },
    { vendor: 'Costco', location: 'My Home' },
    t,
  )
  return <NoteAbout {...args} about={about} />
}

export const CartWithMapLink: Story = {
  args: { kind: 'vendor', about: undefined },
  render: (args) => <CartAbout {...args} />,
}

// A long description: folded at 3 lines, with Show more (in a real
// browser; the measure needs a layout).
export const LongDescription: Story = {
  args: {
    kind: 'shelf',
    about: {
      placeName: 'Top shelf',
      description:
        'The shelf above the sink.\nHeavy jars go on the left side, light boxes on the right.\nKeep the rice and the flour in the sealed tubs, never in the bags.\nWipe the shelf on Sundays and check the dates.',
    },
  },
}

// The Settings Notes tab: the same long text, never folded, no Show more.
export const NotFolded: Story = {
  args: {
    kind: 'vendor',
    fold: false,
    about: {
      placeName: 'Costco at Cabin',
      description:
        'The Neihu branch, 1 Main Street.\nPark on level B2, near the lift.\nThe bakery is at the back, on the left.\nCheck out at the self-service tills: they are faster.',
    },
  },
}

// Nothing written: nothing shows.
export const Empty: Story = {
  args: { kind: 'vendor', about: { placeName: 'Costco' } },
}
