import type { Meta, StoryObj } from '@storybook/react'
import { useState } from 'react'
import {
  acceptAllSuggested,
  allNutrientSuggestionsOf,
  type NutrientSuggestionGroup,
  type SuggestionDecision,
} from '@/lib/nutrientSuggestions'
import { referenceViews } from '@/test/referenceFixtures'
import { TemplateNutrientStep } from '.'

const { nutrients } = referenceViews()
const byRef = new Map(nutrients.map((n) => [n.ref, n]))
const FDC = 'https://fdc.nal.usda.gov/food-details/169703/nutrients'

// Like the template's brown rice (3.6 g fibre, 7.54 g protein per 100 g)
const riceSuggestions = allNutrientSuggestionsOf(
  {
    nutrients: {
      'dietary-fibre': { amount: 3.6, unit: 'g', basis: '100g', source: FDC },
      protein: { amount: 7.54, unit: 'g', basis: '100g', source: FDC },
    },
  },
  nutrients,
)

const PICKED: NutrientSuggestionGroup[] = [
  { key: 'new:brown-rice', label: 'Brown Rice', suggestions: riceSuggestions },
]
const YOURS: NutrientSuggestionGroup[] = [
  {
    key: 'item:rice-1',
    label: 'Brown Rice (2 kg)',
    suggestions: riceSuggestions.slice(0, 1),
  },
]

function StepStory({
  picked,
  yours,
}: {
  picked: NutrientSuggestionGroup[]
  yours: NutrientSuggestionGroup[]
}) {
  const [decisions, setDecisions] = useState(
    new Map<string, SuggestionDecision>(),
  )
  return (
    <TemplateNutrientStep
      picked={picked}
      yours={yours}
      nutrientsByRef={byRef}
      decisions={decisions}
      onDecide={(key, decision) =>
        setDecisions((was) => {
          const next = new Map(was)
          if (decision) next.set(key, decision)
          else next.delete(key)
          return next
        })
      }
      onAcceptAll={() =>
        setDecisions((was) => acceptAllSuggested([...picked, ...yours], was))
      }
      onBack={() => {}}
    />
  )
}

const meta = {
  title: 'Components/Template/TemplateNutrientStep',
  component: StepStory,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof StepStory>

export default meta
type Story = StoryObj<typeof meta>

// A picked item and an item the household has: nothing decided yet
export const PickedAndYours: Story = { args: { picked: PICKED, yours: YOURS } }

// No suggestion for the picked items or the household's items
export const NoSuggestions: Story = { args: { picked: [], yours: [] } }
