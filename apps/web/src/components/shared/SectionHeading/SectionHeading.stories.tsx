import type { Meta, StoryObj } from '@storybook/react'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'
import { cn } from '@/lib/utils'
import { SECTION_SPACE_ABOVE, SectionHeading, sectionHeadingClassName } from '.'

const meta = {
  title: 'Components/Shared/SectionHeading',
  component: SectionHeading,
  parameters: {
    layout: 'padded',
  },
} satisfies Meta<typeof SectionHeading>

export default meta
type Story = StoryObj<typeof meta>

// An `h3` inside a dialog: the bulk edit dialog's "Stock Settings".
export const Default: Story = {
  args: {
    children: 'Stock Settings',
    className: 'pt-2',
  },
}

// An `h2` on a page whose title is the `h1`: the item Info tab.
export const AsH2: Story = {
  args: {
    as: 'h2',
    children: 'Advanced Stock Settings',
    className: 'pt-2',
  },
}

// A heading with an extra mark after the name: a tag type a template will
// create (`TagTypeSection` in the Add Item dialog). The tag type name is in a
// `capitalize` span: the heading itself keeps text as written.
export const WithNewMark: Story = {
  args: {
    className: 'my-2',
    children: (
      <>
        <span className="capitalize">category</span>
        <span className="ml-1 text-foreground-muted">(new)</span>
      </>
    ),
  },
}

// The first heading of a form or dialog: nothing comes before it, so no
// line above it.
export const FirstHeading: Story = {
  args: {
    lineAbove: false,
    children: 'At my Garage (only this location)',
  },
}

// Both kinds in one form, as in the quick edit dialog: the first heading
// with no line, then a folding heading with the same look, a line above
// and a chevron, and a heading inside it.
export const FormWithBothKinds: Story = {
  args: { children: 'unused' },
  render: () => (
    <div className="max-w-md space-y-4">
      <SectionHeading lineAbove={false} className="pb-2">
        At my Garage (only this location)
      </SectionHeading>
      <p className="text-sm">Packed, Unpacked, Target, Refill…</p>
      <Accordion
        type="single"
        collapsible
        defaultValue="settings"
        className={SECTION_SPACE_ABOVE}
      >
        <AccordionItem value="settings" className="border-b-0">
          <AccordionTrigger
            className={cn(
              'pb-2',
              sectionHeadingClassName({ spaceAbove: false }),
            )}
          >
            Stock settings (applies to every location)
          </AccordionTrigger>
          <AccordionContent className="space-y-4 pt-2">
            <p className="text-sm">Consumable, Package Unit…</p>
            <SectionHeading>
              Advanced Stock Settings (applies to every location)
            </SectionHeading>
            <p className="text-sm">Track in measurement…</p>
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </div>
  ),
}
