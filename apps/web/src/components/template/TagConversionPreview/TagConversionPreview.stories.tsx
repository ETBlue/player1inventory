import type { Meta, StoryObj } from '@storybook/react'
import { fn } from 'storybook/test'
import {
  type ConversionPreviewLine,
  TagConversionPreview,
} from './TagConversionPreview'

const LINES: ConversionPreviewLine[] = [
  {
    tagId: 'tag-e',
    tagName: 'Tocopherols (Vitamin E)',
    itemCount: 3,
    action: 'convert',
    nutrientName: 'Vitamin E',
    shownName: 'Tocopherols (Vitamin E)',
    parentName: 'Vitamins',
  },
  {
    tagId: 'tag-poly',
    tagName: 'polyphenols & Flavonoids',
    itemCount: 5,
    action: 'convert',
    nutrientName: 'Polyphenols',
    shownName: 'Polyphenols',
    parentName: null,
  },
  {
    tagId: 'tag-refined',
    tagName: 'Refined Carbs',
    itemCount: 2,
    action: 'own',
    nutrientName: null,
    shownName: 'Refined Carbs',
    parentName: null,
  },
  {
    tagId: 'tag-wfpc',
    tagName: 'Whole-Food Plant Carbohydrates',
    itemCount: 4,
    action: 'keep',
    nutrientName: null,
    shownName: null,
    parentName: null,
  },
  {
    tagId: 'tag-test',
    tagName: 'TEST',
    itemCount: 0,
    action: 'delete',
    nutrientName: null,
    shownName: null,
    parentName: null,
  },
]

const meta = {
  title: 'Components/Template/TagConversionPreview',
  component: TagConversionPreview,
  args: { lines: LINES, onBack: fn(), onConfirm: fn() },
} satisfies Meta<typeof TagConversionPreview>

export default meta
type Story = StoryObj<typeof meta>

export const Mixed: Story = {}

/** Two tags go into one nutrient */
export const Merge: Story = {
  args: {
    lines: [
      {
        tagId: 'tag-omega3',
        tagName: 'Omega-3',
        itemCount: 2,
        action: 'merge',
        nutrientName: 'Omega-3 fatty acids',
        shownName: 'Omega-3 fatty acids',
        parentName: 'Fatty acids',
      },
      {
        tagId: 'tag-fish-oil',
        tagName: 'Fish oil',
        itemCount: 1,
        action: 'merge',
        nutrientName: 'Omega-3 fatty acids',
        shownName: 'Omega-3 fatty acids',
        parentName: 'Fatty acids',
      },
    ],
  },
}

export const Converting: Story = { args: { isConverting: true } }

export const Failed: Story = { args: { error: true } }

/** Every tag is kept: Confirm is off */
export const NothingToChange: Story = {
  args: { lines: LINES.filter((line) => line.action === 'keep') },
}
