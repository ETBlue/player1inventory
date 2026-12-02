import type { Meta, StoryObj } from '@storybook/react'
import { useState } from 'react'
import type { ApplyCurrent } from '@/lib/applyTemplate'
import { suggest, type TemplateSuggestion } from '@/lib/templateSuggestions'
import { ApplyTemplateDialog } from './ApplyTemplateDialog'

// The REAL dialog, open on a template entry. Apply and Cancel write what
// happened in a line under it, so a story shows what Apply would hand back.
function entryOf<K extends 'item' | 'tag' | 'tagType' | 'vendor'>(
  kind: K,
  text: string,
  key: string,
): TemplateSuggestion<K> {
  const found = suggest(kind, text).find((e) => e.key === key)
  if (!found) throw new Error(`no template ${kind} ${key}`)
  return found
}

const MILK = entryOf('item', 'milk', 'milk')

const NEW_ITEM: ApplyCurrent = {
  names: { en: 'milk' },
  tagIds: [],
  settings: {
    packageUnitNames: {},
    measurementUnitNames: {},
    amountPerPackage: undefined,
    consumeAmount: 1,
    targetUnit: 'package',
  },
}

function Harness({
  entry,
  current,
  tagMatches,
}: {
  entry: TemplateSuggestion
  current: ApplyCurrent
  tagMatches?: Parameters<typeof ApplyTemplateDialog>[0]['tagMatches']
}) {
  const [open, setOpen] = useState(true)
  const [result, setResult] = useState('nothing yet')
  return (
    <div className="p-4 space-y-2">
      <button type="button" onClick={() => setOpen(true)}>
        Open again
      </button>
      <p>Result: {result}</p>
      <ApplyTemplateDialog
        entry={open ? entry : null}
        current={current}
        tagMatches={tagMatches}
        onApply={(next) => {
          setResult(JSON.stringify(next))
          setOpen(false)
        }}
        onCancel={() => {
          setResult('cancelled')
          setOpen(false)
        }}
      />
    </div>
  )
}

const meta: Meta<typeof Harness> = {
  title: 'Components/Item/ApplyTemplateDialog',
  component: Harness,
}
export default meta
type Story = StoryObj<typeof Harness>

/** A new item typed "milk": every empty row checked, the units linked */
export const NewItem: Story = {
  args: {
    entry: MILK,
    current: NEW_ITEM,
    tagMatches: [
      {
        key: 'refrigerated',
        names: { en: 'Refrigerated', tw: '冷藏' },
        tagId: 'tag-fridge',
      },
      { key: 'drinks', names: { en: 'Drinks', tw: '飲料' }, tagId: undefined },
    ],
  },
}

/** An item with its own values: those rows start unchecked */
export const ItemWithOtherValues: Story = {
  args: {
    entry: MILK,
    current: {
      names: { en: 'Whole milk', tw: '鮮奶' },
      settings: {
        packageUnitNames: { en: 'carton' },
        measurementUnitNames: { en: 'mL', tw: '毫升' },
        amountPerPackage: 1000,
        consumeAmount: 2,
        targetUnit: 'package',
      },
    },
  },
}

/** Everything already set: no checkbox but the names */
export const AlreadySet: Story = {
  args: {
    entry: MILK,
    current: {
      names: { en: 'Milk' },
      settings: {
        packageUnitNames: { en: 'bottle', tw: '瓶' },
        measurementUnitNames: { en: 'mL', tw: '毫升' },
        amountPerPackage: 936,
        consumeAmount: 250,
        targetUnit: 'measurement',
      },
    },
  },
}

/** A vendor: names only */
export const Vendor: Story = {
  args: {
    entry: entryOf('vendor', 'costco', 'costco'),
    current: { names: { en: 'costco' } },
  },
}
