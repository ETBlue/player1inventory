import type { Meta, StoryObj } from '@storybook/react'
import { useState } from 'react'
import { fn } from 'storybook/test'
import type { ConversionDraft } from '@/lib/tagConversion'
import {
  type ConversionTagRow,
  type NutrientOption,
  TagConversionForm,
} from './TagConversionForm'

const TAGS: ConversionTagRow[] = [
  {
    tagId: 'tag-e',
    label: 'Tocopherols (Vitamin E)',
    itemCount: 3,
    matchRef: 'b:vitamin-e',
  },
  {
    tagId: 'tag-poly',
    label: 'polyphenols & Flavonoids',
    itemCount: 5,
    matchRef: 'b:polyphenols',
  },
  { tagId: 'tag-omega', label: 'Omega-3', itemCount: 2, matchRef: 'b:omega-3' },
  {
    tagId: 'tag-wfpc',
    label: 'Whole-Food Plant Carbohydrates',
    itemCount: 4,
    matchRef: null,
  },
  { tagId: 'tag-test', label: 'TEST', itemCount: 0, matchRef: null },
]

const NUTRIENTS: NutrientOption[] = [
  { ref: 'b:omega-3', label: 'Omega-3 fatty acids' },
  { ref: 'b:polyphenols', label: 'Polyphenols' },
  { ref: 'b:vitamin-c', label: 'Vitamin C' },
  { ref: 'b:vitamin-e', label: 'Vitamin E' },
  { ref: 'h:own-refined', label: 'Refined carbs' },
]

const DEFAULTS: ConversionDraft[] = TAGS.map((tag) =>
  tag.matchRef
    ? {
        tagId: tag.tagId,
        action: 'convert',
        nutrientRef: tag.matchRef,
        keepName: false,
      }
    : { tagId: tag.tagId, action: 'keep', nutrientRef: null, keepName: false },
)

/** The real component with its drafts in state, like the page */
function Stateful(props: {
  drafts: ConversionDraft[]
  tags?: ConversionTagRow[]
  onPreview: () => void
  onBack: () => void
}) {
  const [drafts, setDrafts] = useState(props.drafts)
  return (
    <TagConversionForm
      tags={props.tags ?? TAGS}
      drafts={drafts}
      onDraftsChange={setDrafts}
      nutrients={NUTRIENTS}
      onBack={props.onBack}
      onPreview={props.onPreview}
    />
  )
}

const meta = {
  title: 'Components/Template/TagConversionForm',
  component: Stateful,
  args: { drafts: DEFAULTS, onPreview: fn(), onBack: fn() },
} satisfies Meta<typeof Stateful>

export default meta
type Story = StoryObj<typeof meta>

/** The defaults: matched tags convert with the built-in names, the rest stay */
export const Defaults: Story = {}

/** One row keeps its own name, so the switch for all is off */
export const OneKeepsItsName: Story = {
  args: {
    drafts: DEFAULTS.map((d) =>
      d.tagId === 'tag-e' ? { ...d, keepName: true } : d,
    ),
  },
}

/** Run again: only the kept tags are left */
export const OnlyKeptTagsLeft: Story = {
  args: {
    tags: TAGS.filter((tag) => tag.matchRef === null),
    drafts: DEFAULTS.filter((d) => d.action === 'keep'),
  },
}
