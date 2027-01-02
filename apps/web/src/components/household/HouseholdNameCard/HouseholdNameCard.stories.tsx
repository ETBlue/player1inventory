import {
  MockedProvider,
  type MockedProviderProps,
} from '@apollo/client/testing/react'
import type { Meta, StoryObj } from '@storybook/react'
import { GetHouseholdDocument } from '@/generated/graphql'
import { HouseholdNameCard } from '.'

// The card shows in cloud mode only, so every story sets `data-mode` to
// `cloud` in `beforeEach`. `GetHousehold` is mocked through `MockedProvider`.
// Saving in Storybook sends a `RenameHousehold` that no mock answers, so it
// shows the general error toast. Fixtures stay module-local: CSF turns every
// named export into a story.
function mocksFor(
  role: 'owner' | 'manager' | 'member',
  name = "ET's Household",
  description: string | null = DESCRIPTION,
) {
  const mocks: NonNullable<MockedProviderProps['mocks']> = [
    {
      request: { query: GetHouseholdDocument },
      result: {
        data: {
          household: {
            __typename: 'Household',
            id: 'household-1',
            name,
            description,
            role,
            hasOwner: true,
            maxLocationDepth: 4,
            pendingTransfer: null,
          },
        },
      },
      maxUsageCount: Number.POSITIVE_INFINITY,
    },
  ]
  return mocks
}

// The household description (notes plan PR 6). Demo text.
const DESCRIPTION =
  'The flat on the 3rd floor. Spare keys are in the blue box by the door.'

// 120 characters: 20 over the limit.
const LONG_NAME = `${'Very Long Name '.repeat(7)}Household's Hou`

function cloudMode() {
  localStorage.setItem('data-mode', 'cloud')
  return () => localStorage.removeItem('data-mode')
}

const meta: Meta<typeof HouseholdNameCard> = {
  title: 'Components/Household/HouseholdNameCard',
  component: HouseholdNameCard,
  parameters: {
    layout: 'padded',
  },
}

export default meta
type Story = StoryObj<typeof HouseholdNameCard>

// The owner: a name field and a Description field, with one Save. Save stays
// off until one of them changes.
export const Owner: Story = {
  decorators: [
    (Story) => (
      <MockedProvider mocks={mocksFor('owner')}>
        <Story />
      </MockedProvider>
    ),
  ],
  beforeEach: cloudMode,
}

// A manager (a member looks the same): the name as text, the description read
// only, and who can change them.
export const Manager: Story = {
  decorators: [
    (Story) => (
      <MockedProvider mocks={mocksFor('manager')}>
        <Story />
      </MockedProvider>
    ),
  ],
  beforeEach: cloudMode,
}

// A member, and the household has no description. The name and the
// Description show read only, the empty field too (design guide, *Patterns ›
// Permissions and read-only*, *Read only, never hidden*).
export const MemberNoDescription: Story = {
  decorators: [
    (Story) => (
      <MockedProvider mocks={mocksFor('member', "ET's Household", null)}>
        <Story />
      </MockedProvider>
    ),
  ],
  beforeEach: cloudMode,
}

// The owner, with a stored name over 100 characters. The add_households
// migration made names from the display name with no cap. The field shows the
// length error at once, and Save stays off until the name is short enough.
export const OwnerNameTooLong: Story = {
  decorators: [
    (Story) => (
      <MockedProvider mocks={mocksFor('owner', LONG_NAME, null)}>
        <Story />
      </MockedProvider>
    ),
  ],
  beforeEach: cloudMode,
}
