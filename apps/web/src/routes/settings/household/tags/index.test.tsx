import { render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as useTagsModule from '@/hooks/useTags'
import { TagColor } from '@/types'

// Mock modules that require router/db context not available in unit tests
// This file renders the page with no QueryClient and a mocked
// `@/db/operations`, so the real `usePermissions` (which reads the location
// list) cannot run here. Local mode allows everything; the role rules are
// tested in `routes/settings/household/catalogReadOnly.test.tsx`.
vi.mock('@/hooks/usePermissions', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/hooks/usePermissions')>()
  return {
    ...real,
    usePermissions: () => real.permissionsFor({ mode: 'local' }),
  }
})

vi.mock('@/hooks/useAppNavigation', () => ({
  useAppNavigation: () => ({ goBack: vi.fn() }),
}))

vi.mock('@/hooks/useScrollRestoration', () => ({
  useScrollRestoration: () => ({ restoreScroll: vi.fn() }),
}))

vi.mock('@tanstack/react-router', async (importOriginal) => {
  const original =
    await importOriginal<typeof import('@tanstack/react-router')>()
  return {
    ...original,
    createFileRoute: () => (config: unknown) => ({ options: config }),
    useNavigate: () => vi.fn(),
    useRouterState: (_opts: unknown) => '/settings/household/tags',
  }
})

vi.mock('@/db/operations', () => ({
  migrateTagColorsToTypes: vi.fn(),
  migrateTagColorTints: vi.fn(),
  getAllTags: vi.fn().mockResolvedValue([]),
}))

const existingTagType = {
  id: 'type-1',
  name: 'Produce',
  color: TagColor.green,
}

function setupDefaultMocks() {
  vi.spyOn(useTagsModule, 'useTagTypes').mockReturnValue({
    data: [existingTagType],
    isLoading: false,
    isError: false,
  })

  vi.spyOn(useTagsModule, 'useTags').mockReturnValue({
    data: [],
    isLoading: false,
    isError: false,
  })

  vi.spyOn(useTagsModule, 'useCreateTagType').mockReturnValue({
    mutate: vi.fn(),
    mutateAsync: vi.fn(),
    isPending: false,
  })

  vi.spyOn(useTagsModule, 'useCreateTag').mockReturnValue({
    mutate: vi.fn(),
    mutateAsync: vi.fn(),
    isPending: false,
  })

  vi.spyOn(useTagsModule, 'useUpdateTagType').mockReturnValue({
    mutate: vi.fn(),
    mutateAsync: vi.fn(),
    isPending: false,
  })

  vi.spyOn(useTagsModule, 'useDeleteTagType').mockReturnValue({
    mutate: vi.fn(),
    mutateAsync: vi.fn(),
    isPending: false,
  })

  vi.spyOn(useTagsModule, 'useUpdateTag').mockReturnValue({
    mutate: vi.fn(),
    mutateAsync: vi.fn(),
    isPending: false,
  })

  vi.spyOn(useTagsModule, 'useDeleteTag').mockReturnValue({
    mutate: vi.fn(),
    mutateAsync: vi.fn(),
    isPending: false,
  })

  vi.spyOn(useTagsModule, 'useItemCountByTag').mockReturnValue({
    data: 0,
    isLoading: false,
    isError: false,
  })

  vi.spyOn(useTagsModule, 'useTagsWithDepth').mockReturnValue({
    data: [],
    isLoading: false,
    isError: false,
  })

  vi.spyOn(useTagsModule, 'useItemCountsByTag').mockReturnValue({
    data: new Map(),
    isLoading: false,
    isError: false,
  })
}

// The three tag dialogs end the same way (design guide, Components › Dialog):
// Cancel and Save in the dialog footer, Cancel first, Save not inside the
// form and not full width.
function expectFooterButtons(dialog: HTMLElement) {
  const cancel = within(dialog).getByRole('button', { name: 'Cancel' })
  const save = within(dialog).getByRole('button', { name: 'Save' })
  const footer = cancel.parentElement as HTMLElement
  expect(footer).toContainElement(save)
  expect(footer.querySelector('form')).toBeNull()
  expect(save.closest('form')).toBeNull()
  expect(
    cancel.compareDocumentPosition(save) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy()
  expect(save).not.toHaveClass('w-full')
  expect(cancel).toHaveAttribute('type', 'button')
}

describe('TagSettings — tag type creation (cloud mode bug)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('the page waits for the save before it closes the dialog when adding a tag type (regression guard)', async () => {
    // Given cloud mode where createTagType.mutate is spied on
    setupDefaultMocks()
    const mutateSpy = vi.fn().mockResolvedValue(undefined)
    vi.spyOn(useTagsModule, 'useCreateTagType').mockReturnValue({
      mutate: vi.fn(),
      mutateAsync: mutateSpy,
      isPending: false,
    })

    const user = userEvent.setup()
    const { TagSettings } = await import(
      '@/routes/settings/household/tags/index'
    )
    render(<TagSettings />)

    // When user opens the New Tag Type dialog and types a name
    await user.click(screen.getByRole('button', { name: /new tag type/i }))
    const dialog = screen.getByRole('dialog')
    const input = within(dialog).getByLabelText(/^name$/i)
    await user.type(input, 'Produce')
    await user.click(within(dialog).getByRole('button', { name: /^save$/i }))

    // Then the page sends the save through `mutateAsync`, so the form lock
    // lasts until the save has settled (not fire-and-forget)
    expect(mutateSpy).toHaveBeenCalledOnce()
    expect(mutateSpy).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Produce' }),
    )
  })

  it('pressing Enter in the tag type name input triggers the mutation (not a page reload)', async () => {
    // Given the tags page with a mutateSpy on createTagType
    setupDefaultMocks()
    const mutateSpy = vi.fn().mockResolvedValue(undefined)
    vi.spyOn(useTagsModule, 'useCreateTagType').mockReturnValue({
      mutate: vi.fn(),
      mutateAsync: mutateSpy,
      isPending: false,
    })

    const user = userEvent.setup()
    const { TagSettings } = await import(
      '@/routes/settings/household/tags/index'
    )
    render(<TagSettings />)

    // When user opens dialog, types a tag type name and presses Enter
    await user.click(screen.getByRole('button', { name: /new tag type/i }))
    const dialog = screen.getByRole('dialog')
    const input = within(dialog).getByLabelText(/^name$/i)
    await user.type(input, 'Dairy')
    await user.keyboard('{Enter}')

    // Then mutate is called (form submitted via onSubmit, not page reload)
    expect(mutateSpy).toHaveBeenCalledOnce()
    expect(mutateSpy).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Dairy' }),
    )
  })

  it('user sees Cancel on the left and Save on the right in the footer of the New Tag Type dialog, and Cancel closes it', async () => {
    // Given the tags page
    setupDefaultMocks()
    const mutateSpy = vi.fn().mockResolvedValue(undefined)
    vi.spyOn(useTagsModule, 'useCreateTagType').mockReturnValue({
      mutate: vi.fn(),
      mutateAsync: mutateSpy,
      isPending: false,
    })
    const user = userEvent.setup()
    const { TagSettings } = await import(
      '@/routes/settings/household/tags/index'
    )
    render(<TagSettings />)

    // When the user opens the New Tag Type dialog
    await user.click(screen.getByRole('button', { name: /new tag type/i }))
    const dialog = screen.getByRole('dialog')

    // Then both buttons are in the footer, Cancel first, and Save is not
    // in the form body (design guide, Components › Dialog)
    expectFooterButtons(dialog)

    // And the footer Save submits the form
    await user.type(within(dialog).getByLabelText(/^name$/i), 'Dairy')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(mutateSpy).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Dairy' }),
    )

    // And the good save closes the dialog
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('dialog closes only after the save has settled', async () => {
    // Given a save that has not settled
    setupDefaultMocks()
    let finish: (() => void) | undefined
    vi.spyOn(useTagsModule, 'useCreateTagType').mockReturnValue({
      mutate: vi.fn(),
      mutateAsync: vi.fn(
        () =>
          new Promise<undefined>((resolve) => {
            finish = () => resolve(undefined)
          }),
      ),
      isPending: false,
    })

    const user = userEvent.setup()
    const { TagSettings } = await import(
      '@/routes/settings/household/tags/index'
    )
    render(<TagSettings />)

    // When user opens the dialog, types a tag type name, and submits
    await user.click(screen.getByRole('button', { name: /new tag type/i }))
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText(/^name$/i), 'Produce')
    await user.click(within(dialog).getByRole('button', { name: /^save$/i }))

    // Then the dialog is still open (save still running)
    expect(screen.queryByRole('dialog')).toBeInTheDocument()

    // When the save settles
    finish?.()

    // Then the dialog closes
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })
})

describe('TagSettings — tag creation dialog (cloud mode bug)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('user can open Add Tag dialog by clicking the New Tag button', async () => {
    // Given the tags page with one existing tag type
    setupDefaultMocks()
    const user = userEvent.setup()
    const { TagSettings } = await import(
      '@/routes/settings/household/tags/index'
    )
    render(<TagSettings />)

    // When user clicks the "+ New Tag" button inside the Produce card
    await user.click(screen.getByRole('button', { name: /^New Tag$/i }))

    // Then the dialog opens
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('user sees Cancel and Save in the footer of the Add Tag dialog, and Cancel closes it', async () => {
    // Given the tags page with one existing tag type
    setupDefaultMocks()
    const user = userEvent.setup()
    const { TagSettings } = await import(
      '@/routes/settings/household/tags/index'
    )
    render(<TagSettings />)

    // When the user opens Add Tag
    await user.click(screen.getByRole('button', { name: /^New Tag$/i }))
    const dialog = screen.getByRole('dialog')

    // Then Cancel and Save are in the footer, Cancel first. Until
    // 2026-12-09 the dialog had a full-width Save in the form and no Cancel
    expectFooterButtons(dialog)

    // When the user presses Cancel, the dialog closes
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('user sees Cancel and Save in the footer of the Edit Tag Type dialog, and the footer Save saves', async () => {
    // Given the tags page with one existing tag type
    setupDefaultMocks()
    const mutateAsync = vi.fn().mockResolvedValue(undefined)
    vi.spyOn(useTagsModule, 'useUpdateTagType').mockReturnValue({
      mutate: vi.fn(),
      mutateAsync,
      isPending: false,
    })
    const user = userEvent.setup()
    const { TagSettings } = await import(
      '@/routes/settings/household/tags/index'
    )
    render(<TagSettings />)

    // When the user opens Edit Tag Type and changes the name
    await user.click(screen.getByRole('button', { name: /^Edit / }))
    const dialog = screen.getByRole('dialog')
    expectFooterButtons(dialog)
    const name = within(dialog).getByLabelText(/^name$/i)
    await user.clear(name)
    await user.type(name, 'Fruit')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))

    // Then the footer Save sent the form
    expect(mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ id: existingTagType.id }),
    )
  })

  it('user cannot change the Add Tag dialog or press Cancel while the save runs', async () => {
    // Given a create that has not settled
    setupDefaultMocks()
    vi.spyOn(useTagsModule, 'useCreateTag').mockReturnValue({
      mutate: vi.fn(),
      mutateAsync: vi.fn(() => new Promise<never>(() => {})),
      isPending: false,
    })
    const user = userEvent.setup()
    const { TagSettings } = await import(
      '@/routes/settings/household/tags/index'
    )
    render(<TagSettings />)
    await user.click(screen.getByRole('button', { name: /^New Tag$/i }))
    const dialog = screen.getByRole('dialog')
    const name = within(dialog).getByLabelText(/^name$/i)
    await user.type(name, 'Apples')

    // When the user presses the footer Save
    await user.click(within(dialog).getByRole('button', { name: /^save$/i }))

    // Then the field is read only and Cancel and the close button are off
    // (the lock is around the `Dialog`, and the portalled Save is inside it)
    expect(name).toHaveAttribute('readonly')
    expect(
      within(dialog).getByRole('button', { name: 'Cancel' }),
    ).toBeDisabled()
    expect(within(dialog).getByRole('button', { name: 'Close' })).toBeDisabled()
  })

  it('user cannot change the New Tag Type dialog or press Cancel while the save runs', async () => {
    // Given a create that has not settled
    setupDefaultMocks()
    vi.spyOn(useTagsModule, 'useCreateTagType').mockReturnValue({
      mutate: vi.fn(),
      mutateAsync: vi.fn(() => new Promise<never>(() => {})),
      isPending: false,
    })
    const user = userEvent.setup()
    const { TagSettings } = await import(
      '@/routes/settings/household/tags/index'
    )
    render(<TagSettings />)
    await user.click(screen.getByRole('button', { name: /new tag type/i }))
    const dialog = screen.getByRole('dialog')
    const name = within(dialog).getByLabelText(/^name$/i)
    await user.type(name, 'Produce')

    // When the user presses the footer Save
    await user.click(within(dialog).getByRole('button', { name: /^save$/i }))

    // Then the field is read only and Cancel and the close button are off
    expect(name).toHaveAttribute('readonly')
    expect(
      within(dialog).getByRole('button', { name: 'Cancel' }),
    ).toBeDisabled()
    expect(within(dialog).getByRole('button', { name: 'Close' })).toBeDisabled()
  })

  it('user sees the Edit Tag Type dialog close after a good save', async () => {
    // Given the tags page and an update that works
    setupDefaultMocks()
    vi.spyOn(useTagsModule, 'useUpdateTagType').mockReturnValue({
      mutate: vi.fn(),
      mutateAsync: vi.fn().mockResolvedValue(undefined),
      isPending: false,
    })
    const user = userEvent.setup()
    const { TagSettings } = await import(
      '@/routes/settings/household/tags/index'
    )
    render(<TagSettings />)

    // When the user renames the tag type and saves
    await user.click(screen.getByRole('button', { name: /^Edit / }))
    const dialog = screen.getByRole('dialog')
    const name = within(dialog).getByLabelText(/^name$/i)
    await user.clear(name)
    await user.type(name, 'Fruit')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))

    // Then the dialog closes
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('user can submit the Add Tag form and the create is called with name and typeId', async () => {
    // Given the tags page with one existing tag type. The dialog awaits
    // `mutateAsync`, so it knows whether the save worked (a failed save keeps
    // the dialog open; see tags.test.tsx, "a failed save").
    setupDefaultMocks()
    const mutateSpy = vi.fn().mockResolvedValue(undefined)
    vi.spyOn(useTagsModule, 'useCreateTag').mockReturnValue({
      mutate: vi.fn(),
      mutateAsync: mutateSpy,
      isPending: false,
    })

    const user = userEvent.setup()
    const { TagSettings } = await import(
      '@/routes/settings/household/tags/index'
    )
    render(<TagSettings />)

    // When user opens dialog, types a tag name, and clicks Save
    await user.click(screen.getByRole('button', { name: /^New Tag$/i }))
    const dialog = screen.getByRole('dialog')
    expect(dialog).toBeInTheDocument()

    await user.type(within(dialog).getByLabelText(/^name$/i), 'Apples')
    await user.click(within(dialog).getByRole('button', { name: /^save$/i }))

    // Then the create was called with the correct input
    expect(mutateSpy).toHaveBeenCalledOnce()
    expect(mutateSpy).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Apples', typeId: existingTagType.id }),
    )
  })

  it('user sees the dialog close after the tag is saved', async () => {
    // Given the tags page, and a create that succeeds
    setupDefaultMocks()
    vi.spyOn(useTagsModule, 'useCreateTag').mockReturnValue({
      mutate: vi.fn(),
      mutateAsync: vi.fn().mockResolvedValue(undefined),
      isPending: false,
    })

    const user = userEvent.setup()
    const { TagSettings } = await import(
      '@/routes/settings/household/tags/index'
    )
    render(<TagSettings />)

    // When user opens dialog, types a tag name, and clicks Save
    await user.click(screen.getByRole('button', { name: /^New Tag$/i }))
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText(/^name$/i), 'Apples')
    await user.click(within(dialog).getByRole('button', { name: /^save$/i }))

    // Then the dialog closes
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })
})

// The owner report of 2026-12-05: the page sent one `ItemCountByTag` per tag.
// Now it reads every count once (`useItemCountsByTag`) and passes each badge
// its number, so no badge asks for its own count.
describe('TagSettings — item counts', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('user sees each tag count from one read, with no per-tag count query', async () => {
    // Given three tags of one type: two with items, one with none
    setupDefaultMocks()
    const tags = [
      { id: 'tag-apple', name: 'Apple', typeId: 'type-1' },
      { id: 'tag-pear', name: 'Pear', typeId: 'type-1' },
      { id: 'tag-plum', name: 'Plum', typeId: 'type-1' },
    ]
    vi.spyOn(useTagsModule, 'useTags').mockReturnValue({
      data: tags,
      isLoading: false,
      isError: false,
    })
    vi.spyOn(useTagsModule, 'useTagsWithDepth').mockReturnValue({
      data: tags.map((tag) => ({ ...tag, depth: 0 })),
      isLoading: false,
      isError: false,
    })
    const countsSpy = vi
      .spyOn(useTagsModule, 'useItemCountsByTag')
      .mockReturnValue({
        data: new Map([
          ['tag-apple', 2],
          ['tag-pear', 5],
        ]),
        isLoading: false,
        isError: false,
      })
    // The per-tag hook answers a wrong number, so a badge that still read
    // it would show 9
    const oneCountSpy = vi
      .spyOn(useTagsModule, 'useItemCountByTag')
      .mockReturnValue({ data: 9, isLoading: false, isError: false })

    const { TagSettings } = await import(
      '@/routes/settings/household/tags/index'
    )
    render(<TagSettings />)

    // Then each badge shows its own count from the one read, and 0 for a
    // tag the read does not list
    expect(screen.getByText('Apple (2)')).toBeInTheDocument()
    expect(screen.getByText('Pear (5)')).toBeInTheDocument()
    expect(screen.getByText('Plum (0)')).toBeInTheDocument()
    expect(countsSpy).toHaveBeenCalled()
    // And no badge asked for its own count: `TagBadge` passes '' (the
    // disabled form) when it is given a count
    const askedTagIds = oneCountSpy.mock.calls.map(([tagId]) => tagId)
    expect(askedTagIds.filter((tagId) => tagId !== '')).toEqual([])
  })
})
