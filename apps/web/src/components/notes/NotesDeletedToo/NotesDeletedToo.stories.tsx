import {
  MockedProvider,
  type MockedProviderProps,
} from '@apollo/client/testing/react'
import type { Meta, StoryObj } from '@storybook/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { NotesDeletedWithDocument } from '@/generated/graphql'
import { NotesDeletedToo } from '.'

// The end of a delete confirm's text (notes design 10.6, gap G7). Cloud
// mode, so the count comes from `notesDeletedWith`, mocked here. Each story
// sets the data mode in `beforeEach`. Fixtures stay module-local: CSF turns
// every named export into a story.

function countMock(count: number): NonNullable<MockedProviderProps['mocks']> {
  return [
    {
      request: {
        query: NotesDeletedWithDocument,
        variables: { kind: 'VENDOR', id: 'vendor-costco' },
      },
      result: { data: { notesDeletedWith: count } },
      maxUsageCount: Number.POSITIVE_INFINITY,
    },
  ]
}

const meta: Meta<typeof NotesDeletedToo> = {
  title: 'Components/Notes/NotesDeletedToo',
  component: NotesDeletedToo,
  parameters: { layout: 'padded' },
  args: { target: { kind: 'vendor', id: 'vendor-costco' } },
  beforeEach() {
    localStorage.setItem('data-mode', 'cloud')
    return () => localStorage.removeItem('data-mode')
  },
  render: (args) => (
    // As in the confirm: the dialog's text, then this line
    <p className="text-sm text-foreground-muted">
      Delete Costco? It is removed from 3 items.
      <NotesDeletedToo {...args} />
    </p>
  ),
}

export default meta
type Story = StoryObj<typeof NotesDeletedToo>

function providers(count: number): NonNullable<Story['decorators']> {
  return [
    (Story) => (
      <QueryClientProvider client={new QueryClient()}>
        <MockedProvider mocks={countMock(count)}>
          <Story />
        </MockedProvider>
      </QueryClientProvider>
    ),
  ]
}

// Two notes about Costco, at locations this device has never opened. The
// server counts them, so the line shows.
export const NotesAtOtherLocations: Story = {
  decorators: providers(2),
}

// No note about Costco anywhere: only the dialog's own text.
export const NoNotes: Story = {
  decorators: providers(0),
}
