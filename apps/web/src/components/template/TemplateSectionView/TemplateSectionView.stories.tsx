import type { Meta, StoryObj } from '@storybook/react'
import { Siren } from 'lucide-react'
import { fn } from 'storybook/test'
import { TemplatePackStart } from '@/components/template/TemplatePackStart'
import { TemplateSectionView } from './TemplateSectionView'

const meta = {
  title: 'Components/Template/TemplateSectionView',
  component: TemplateSectionView,
  args: {
    title: 'Emergency packs',
    icon: <Siren aria-hidden="true" />,
    onBack: fn(),
    children: <TemplatePackStart onPick={fn()} />,
  },
} satisfies Meta<typeof TemplateSectionView>

export default meta
type Story = StoryObj<typeof meta>

/** The Emergency packs view, before a pack is picked */
export const EmergencyPacks: Story = {}

/** A view with a short text only */
export const Nutrients: Story = {
  args: {
    title: 'Nutrients',
    icon: undefined,
    children: <p>Nothing to add from the template.</p>,
  },
}
