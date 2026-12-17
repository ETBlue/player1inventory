import { ApolloProvider } from '@apollo/client/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import { setLocationNote } from '@/db/operations'
import { useLocationNotes } from '@/hooks/useLocationNotes'
import i18n from '@/i18n'
import { noopApolloClient } from '@/test/apolloStub'
import {
  ACTIVE_LOCAL_LOCATION,
  asLocationRole,
  OTHER_LOCATION,
  resetRole,
} from '@/test/rolePermissions'
import { cartIdFor, type Location } from '@/types'
import { TargetNotesList } from '.'
import type { RowNoteTarget } from './TargetNotesList'

// The cart description (one vendor at one location) on the vendor's Notes tab
// (cart description design 6.3). Local mode, real Dexie; the roles come
// through the same rules the app uses. The cloud side (the saved cache and the
// server's first answer) is in `TargetNotesList.cart.cloud.test.tsx`.
//
// Home is the ACTIVE location and Cabin is not, and the two carts have
// DIFFERENT texts, so a block that read the active location's cart shows the
// wrong one. Another vendor's cart at Cabin has a third text.

vi.mock('@/hooks/usePermissions', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/hooks/usePermissions')>()
  const { roleOverride } = await import('@/test/rolePermissions')
  return {
    ...real,
    usePermissions: () => {
      const live = real.usePermissions()
      const role = roleOverride()
      return role ? real.permissionsFor(role) : live
    },
  }
})

const probe = vi.hoisted(() => ({
  read: 'ok' as 'ok' | 'fails' | 'never' | 'held',
  /** Lets the `held` reads go. */
  release: () => {},
  reads: 0,
  refuseSave: false,
  saves: [] as unknown[][],
}))
vi.mock('@/db/operations', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/db/operations')>()
  return {
    ...real,
    getCartsOfVendor: async (vendorId: string) => {
      probe.reads++
      if (probe.read === 'fails') throw new Error('read failed')
      if (probe.read === 'never') return new Promise<never>(() => {})
      if (probe.read === 'held') {
        await new Promise<void>((resolve) => {
          probe.release = resolve
        })
      }
      return real.getCartsOfVendor(vendorId)
    },
    setCartDescription: async (
      ...args: Parameters<typeof real.setCartDescription>
    ) => {
      probe.saves.push(args)
      if (probe.refuseSave) throw new Error('refused')
      return real.setCartDescription(...args)
    },
  }
})

const HOME = ACTIVE_LOCAL_LOCATION
const CABIN = OTHER_LOCATION
const ACME: RowNoteTarget = { kind: 'vendor', id: 'acme' }

const edit = (location: string) => `Edit the description of Acme at ${location}`
const add = (location: string) => `Add a description of Acme at ${location}`

async function putCart(
  locationId: string,
  vendorId: string,
  description?: string,
) {
  await db.shoppingCarts.put({
    id: cartIdFor(locationId, vendorId),
    ...(description !== undefined && { description }),
  })
}

/** Shows a line once the notes of Cabin are read, in the same render as the rows. */
function CabinNotesRead() {
  return useLocationNotes(CABIN).data ? <p>The notes are read</p> : null
}

function renderList(target: RowNoteTarget = ACME, name = 'Acme') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const onUnsavedChange = vi.fn()
  render(
    <ApolloProvider client={noopApolloClient}>
      <QueryClientProvider client={queryClient}>
        <TargetNotesList
          target={target}
          name={name}
          onUnsavedChange={onUnsavedChange}
        />
        <CabinNotesRead />
      </QueryClientProvider>
    </ApolloProvider>,
  )
  return { queryClient, onUnsavedChange, user: userEvent.setup() }
}

const about = (location: string) =>
  screen.findByRole('region', { name: `About Acme at ${location}` })
const editor = (location: string) =>
  screen.findByRole('form', { name: `About Acme at ${location}` })

/**
 * The headings, the read-only line and the separator ("---"), in the order
 * they show.
 */
const order = () =>
  Array.from(
    document.querySelectorAll('section h3, section p, [data-notes-separator]'),
  ).flatMap((el) => {
    if (el.hasAttribute('data-notes-separator')) return ['---']
    if (el.tagName === 'H3') return [el.textContent]
    return el.textContent?.startsWith('You can read this note')
      ? ['read only']
      : []
  })

describe('TargetNotesList: the vendor description at each location', () => {
  beforeEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()))
    const now = new Date('2026-12-01T00:00:00Z')
    await db.locations.bulkPut(
      [
        [HOME, 'Home'],
        [CABIN, 'Cabin'],
      ].map(
        ([id, name], order): Location => ({
          id: id as string,
          name: name as string,
          order,
          isDefault: order === 0,
          createdAt: now,
          updatedAt: now,
        }),
      ),
    )
    await db.vendors.put({
      id: 'acme',
      name: 'Acme',
      names: { en: 'Acme' },
      createdAt: now,
    })
    await putCart(HOME, 'acme', 'Home branch')
    await putCart(CABIN, 'acme', 'Cabin branch')
    await putCart(CABIN, 'other', 'Another vendor')
    probe.read = 'ok'
    probe.reads = 0
    probe.refuseSave = false
    probe.saves = []
  })

  afterEach(() => {
    resetRole()
    vi.restoreAllMocks()
  })

  it("user sees each location's own description, not the active location's", async () => {
    // Given different texts at Home (active) and at Cabin
    renderList()

    // Then each shows under its own location
    expect(
      within(await about('Home')).getByText('Home branch'),
    ).toBeInTheDocument()
    expect(
      within(await about('Cabin')).getByText('Cabin branch'),
    ).toBeInTheDocument()
    expect(screen.queryByText('Another vendor')).toBeNull()
  })

  it('user sees the whole description on the Notes tab, never folded', async () => {
    // Given a description that measures longer than 3 lines (jsdom has no
    // layout, so the two sizes are set by hand)
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(120)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(60)
    renderList()

    // Then the text is not clamped, and there is no Show more
    const text = within(await about('Home')).getByText('Home branch')
    expect(text).not.toHaveClass('line-clamp-3')
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull()
  })

  it('user sees the notes of all locations first, then one line, then the descriptions of all locations', async () => {
    // Given a participant at Home and a viewer at Cabin, with a note and a
    // description at both
    asLocationRole('participant', 'member')
    await setLocationNote(HOME, ACME, 'Home note', null)
    await setLocationNote(CABIN, ACME, 'Cabin note', null)
    renderList()

    // Then the two groups are apart, each in list order, and the read-only
    // line stays with its note
    await waitFor(() =>
      expect(order()).toEqual([
        'Note for Acme at Home',
        'Note for Acme at Cabin',
        'read only',
        '---',
        'About Acme at Home',
        'About Acme at Cabin',
      ]),
    )
  })

  it('user sees no line when only descriptions show', async () => {
    // Given a person who can only read Cabin, the only location, with no note
    asLocationRole('participant', 'member')
    await db.locations.delete(HOME)
    renderList()

    await waitFor(() => expect(order()).toEqual(['About Acme at Cabin']))
    // And the empty line does not show: the tab is not empty
    expect(screen.queryByText(/No location has a note/)).toBeNull()
  })

  it('user sees no line when only notes show', async () => {
    // Given carts with no description, and a person who may not write one
    asLocationRole('participant', 'member')
    await putCart(HOME, 'acme')
    await putCart(CABIN, 'acme')
    await setLocationNote(CABIN, ACME, 'Cabin note', null)
    probe.read = 'held'
    renderList()
    const onlyNotes = [
      'Note for Acme at Home',
      'Note for Acme at Cabin',
      'read only',
    ]

    // Then there is no line while the carts are read, and none after
    await waitFor(() => expect(order()).toEqual(onlyNotes))
    await waitFor(() => expect(probe.reads).toBe(1))
    await act(async () => probe.release())
    expect(order()).toEqual(onlyNotes)
  })

  it('user can edit the description at the second location, and only the text is written there', async () => {
    // Given an organizer at both locations
    const { user } = renderList()

    // When the user edits the Cabin text
    await user.click(await screen.findByRole('button', { name: edit('Cabin') }))
    const form = within(await editor('Cabin'))
    expect(form.getByLabelText('Description')).toHaveValue('Cabin branch')
    await user.type(form.getByLabelText('Description'), ', 2F')
    await user.click(form.getByRole('button', { name: /^Save/ }))

    // Then the block shows it, only the text was sent, and Home did not change
    expect(
      await within(await about('Cabin')).findByText('Cabin branch, 2F'),
    ).toBeInTheDocument()
    expect(probe.saves).toEqual([
      [CABIN, 'acme', { description: 'Cabin branch, 2F' }],
    ])
    expect(
      (await db.shoppingCarts.get(cartIdFor(HOME, 'acme')))?.description,
    ).toBe('Home branch')
    // And the focus is back on Edit
    expect(screen.getByRole('button', { name: edit('Cabin') })).toHaveFocus()
  })

  it('user can clear the description, and Add a description shows again', async () => {
    const { user } = renderList()
    await user.click(await screen.findByRole('button', { name: edit('Cabin') }))
    const form = within(await editor('Cabin'))
    await user.clear(form.getByLabelText('Description'))
    await user.click(form.getByRole('button', { name: /^Save/ }))

    expect(
      await screen.findByRole('button', { name: add('Cabin') }),
    ).toHaveTextContent('Add a description')
    // And the row has the same title as the Notes panel
    expect(
      screen.getByRole('heading', { name: 'About Acme at Cabin' }),
    ).toBeInTheDocument()
    expect(
      await db.shoppingCarts.get(cartIdFor(CABIN, 'acme')),
    ).not.toHaveProperty('description')
  })

  it('user can add a description where no cart exists yet', async () => {
    await db.shoppingCarts.delete(cartIdFor(CABIN, 'acme'))
    const { user } = renderList()
    await user.click(await screen.findByRole('button', { name: add('Cabin') }))
    const form = within(await editor('Cabin'))
    await user.type(form.getByLabelText('Description'), 'New branch')
    await user.click(form.getByRole('button', { name: /^Save/ }))

    expect(
      await within(await about('Cabin')).findByText('New branch'),
    ).toBeInTheDocument()
  })

  it('location participant sees the description and no Edit; a viewer sees a description with no note', async () => {
    // Given a household member: participant at Home, viewer at Cabin, no note
    asLocationRole('participant', 'member')
    renderList()

    // Then both texts show, with no way to change them
    await about('Home')
    expect(
      within(await about('Cabin')).getByText('Cabin branch'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: edit('Home') })).toBeNull()
    expect(screen.queryByRole('button', { name: edit('Cabin') })).toBeNull()
    // And the viewer gets no empty note card
    expect(screen.queryByRole('article', { name: /at Cabin/ })).toBeNull()
  })

  it('location participant sees no Add a description', async () => {
    asLocationRole('participant', 'member')
    await putCart(HOME, 'acme')
    renderList()

    await about('Cabin')
    await screen.findByRole('article', { name: 'Note for Acme at Home' })
    expect(screen.queryByRole('button', { name: add('Home') })).toBeNull()
  })

  it('household manager with a viewer role can edit the description, also where there is none', async () => {
    // Given a manager who is a viewer at Home, with no note and no text there
    asLocationRole('viewer', 'manager')
    await putCart(HOME, 'acme')
    const { user } = renderList()

    // When the manager adds one
    await user.click(await screen.findByRole('button', { name: add('Home') }))

    // Then the editor opens, and the note stays read only
    expect(await editor('Home')).toBeInTheDocument()
    expect(
      screen.queryByRole('article', { name: 'Note for Acme at Home' }),
    ).toBeNull()
  })

  it('household member who is a viewer sees nothing about a location with no note and no description', async () => {
    asLocationRole('participant', 'member')
    await putCart(CABIN, 'acme')
    renderList()

    await about('Home')
    expect(screen.queryByText(/Cabin/)).toBeNull()
  })

  it('user has two drafts at one location: closing one keeps the other unsaved, and the location is named once', async () => {
    // Given a note draft and a description draft, both at Cabin
    const { user, onUnsavedChange } = renderList()
    const card = within(
      await screen.findByRole('article', { name: 'Note for Acme at Cabin' }),
    )
    await user.click(card.getByRole('button', { name: 'Add a note' }))
    await user.type(card.getByLabelText('Add a note'), 'Buy filters')
    await user.click(await screen.findByRole('button', { name: edit('Cabin') }))
    const form = within(await editor('Cabin'))
    await user.type(form.getByLabelText('Description'), '!')
    expect(onUnsavedChange).toHaveBeenLastCalledWith(['Cabin'], 'changes')

    // When the note draft is closed
    await user.click(card.getByRole('button', { name: 'Cancel' }))

    // Then the description draft is still unsaved
    expect(onUnsavedChange).toHaveBeenLastCalledWith(['Cabin'], 'changes')

    // When it is closed too, nothing is unsaved
    await user.click(form.getByRole('button', { name: /^Cancel/ }))
    expect(onUnsavedChange).toHaveBeenLastCalledWith([], 'notes')
  })

  it('closing the description draft keeps the note draft unsaved', async () => {
    const { user, onUnsavedChange } = renderList()
    const card = within(
      await screen.findByRole('article', { name: 'Note for Acme at Cabin' }),
    )
    await user.click(card.getByRole('button', { name: 'Add a note' }))
    await user.type(card.getByLabelText('Add a note'), 'Buy filters')
    await user.click(await screen.findByRole('button', { name: edit('Cabin') }))
    const form = within(await editor('Cabin'))
    await user.type(form.getByLabelText('Description'), '!')
    await user.click(form.getByRole('button', { name: /^Cancel/ }))

    expect(onUnsavedChange).toHaveBeenLastCalledWith(['Cabin'], 'notes')
    expect(card.getByLabelText('Add a note')).toHaveValue('Buy filters')
  })

  it('a refetch does not reset an open draft', async () => {
    // Given a draft at Cabin
    const { user, queryClient } = renderList()
    await user.click(await screen.findByRole('button', { name: edit('Cabin') }))
    const form = within(await editor('Cabin'))
    await user.type(form.getByLabelText('Description'), ', 2F')

    // When both carts change somewhere else and are read again
    await putCart(HOME, 'acme', 'Home moved')
    await putCart(CABIN, 'acme', 'Cabin moved')
    await act(() => queryClient.invalidateQueries({ queryKey: ['cart'] }))

    // Then Home shows the new text (the read did run), and the draft stays
    expect(
      await within(await about('Home')).findByText('Home moved'),
    ).toBeInTheDocument()
    expect(form.getByLabelText('Description')).toHaveValue('Cabin branch, 2F')
  })

  it('a refused save keeps the draft and says so', async () => {
    const error = vi.spyOn(toast, 'error')
    probe.refuseSave = true
    const { user } = renderList()
    await user.click(await screen.findByRole('button', { name: edit('Cabin') }))
    const form = within(await editor('Cabin'))
    await user.type(form.getByLabelText('Description'), '!')
    await user.click(form.getByRole('button', { name: /^Save/ }))

    await waitFor(() => expect(error).toHaveBeenCalledTimes(1))
    expect(form.getByLabelText('Description')).toHaveValue('Cabin branch!')
  })

  it('a loaded note does not wait for the cart read, and no Add shows meanwhile', async () => {
    probe.read = 'never'
    await setLocationNote(CABIN, ACME, 'Buy filters', null)
    renderList()

    expect(await screen.findByText('Buy filters')).toBeInTheDocument()
    expect(probe.reads).toBe(1)
    expect(
      screen.queryByRole('button', { name: /description of Acme/ }),
    ).toBeNull()
    expect(screen.queryByText(/Could not load/)).toBeNull()
  })

  it('the list is not counted as empty while the cart read is open', async () => {
    // Given a person who can only read Cabin, the only location, where Acme
    // has no note and no description
    asLocationRole('participant', 'member')
    await db.locations.delete(HOME)
    await putCart(CABIN, 'acme')
    probe.read = 'held'
    renderList()

    // When the notes are read and the carts are not
    expect(await screen.findByText('The notes are read')).toBeInTheDocument()
    await waitFor(() => expect(probe.reads).toBe(1))

    // Then the empty line does not show: there may still be a description
    expect(screen.queryByText(/No location has a note/)).toBeNull()

    // And it shows once the cart read has answered
    await act(async () => probe.release())
    expect(
      await screen.findByText(/No location has a note/),
    ).toBeInTheDocument()
  })

  it('a failed cart read says so per location, keeps the note, and offers no Add', async () => {
    probe.read = 'fails'
    await setLocationNote(CABIN, ACME, 'Buy filters', null)
    renderList()

    expect(
      await screen.findByText(
        'Could not load the description of Acme at Cabin.',
      ),
    ).toBeInTheDocument()
    expect(screen.getByText('Buy filters')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: add('Cabin') })).toBeNull()
  })

  describe('in TW Mandarin', () => {
    beforeEach(async () => {
      await i18n.changeLanguage('tw')
    })
    afterEach(async () => {
      await i18n.changeLanguage('en')
    })

    it('user sees one wording for the description: view, links, Edit, editor and Add', async () => {
      // Given a description and a link at Cabin, and nothing at Home
      await putCart(HOME, 'acme')
      await db.shoppingCarts.update(cartIdFor(CABIN, 'acme'), {
        links: [{ url: 'https://maps.example.com/', kind: 'website' }],
      })
      const { user } = renderList()

      // Then the read-only block has the whole heading, with "關於" at the start
      const block = await screen.findByRole('region', {
        name: '關於在Cabin的Acme購物車',
      })
      expect(
        within(block).getByRole('list', { name: 'Cabin的Acme購物車的連結' }),
      ).toBeInTheDocument()
      // And the note uses the same format
      expect(
        await screen.findByRole('article', { name: '在Cabin的Acme購物車便條' }),
      ).toBeInTheDocument()

      // And Add has the heading, and a name that starts with its visible text
      expect(
        await screen.findByRole('heading', { name: '關於在Home的Acme購物車' }),
      ).toBeInTheDocument()
      expect(
        screen.getByRole('button', {
          name: '新增說明：在Home的Acme購物車說明',
        }),
      ).toHaveTextContent('新增說明')

      // When the user edits the Cabin description, the editor has the same name
      await user.click(
        screen.getByRole('button', { name: '編輯在Cabin的Acme購物車說明' }),
      )
      expect(
        await screen.findByRole('form', { name: '關於在Cabin的Acme購物車' }),
      ).toBeInTheDocument()
    })

    it.each([
      [ACME, 'Acme', '還沒有任何據點有Acme的購物車便條。'],
      [{ kind: 'shelf', id: 'top' }, '冰箱', '還沒有任何據點有冰箱的便條。'],
      [{ kind: 'recipe', id: 'curry' }, '咖哩', '還沒有任何據點有咖哩的便條。'],
    ] as [
      RowNoteTarget,
      string,
      string,
    ][])('user sees the empty line of %o, and only a vendor has a cart in it', async (target, name, text) => {
      // Given a person who can only read Cabin, the only location, where
      // nothing has a note or a description
      asLocationRole('participant', 'member')
      await db.locations.delete(HOME)
      await putCart(CABIN, 'acme')
      renderList(target, name)

      const line = await screen.findByText(/還沒有任何據點/)
      expect(line.textContent).toBe(text)
    })

    it('user sees the same wording when the descriptions could not load', async () => {
      probe.read = 'fails'
      renderList()
      expect(
        await screen.findByText('在Cabin的Acme購物車說明載入失敗。'),
      ).toBeInTheDocument()
    })
  })

  it('a shelf with the same id reads no carts and shows no cart text', async () => {
    await setLocationNote(
      CABIN,
      { kind: 'shelf', id: 'acme' },
      'Shelf note',
      null,
    )
    renderList({ kind: 'shelf', id: 'acme' }, 'top')

    expect(await screen.findByText('Shelf note')).toBeInTheDocument()
    expect(order()).not.toContain('---')
    expect(screen.queryByText('Cabin branch')).toBeNull()
    expect(
      screen.queryByRole('button', { name: /Add a description/ }),
    ).toBeNull()
    expect(probe.reads).toBe(0)
  })

  it('a shelf with no note shows the empty line to a viewer, and waits for no cart read', async () => {
    // Given a person who can only read Cabin, where Acme has a description
    asLocationRole('participant', 'member')
    await db.locations.delete(HOME)
    renderList({ kind: 'shelf', id: 'acme' }, 'top')

    expect(
      await screen.findByText(/No location has a note for/),
    ).toBeInTheDocument()
  })
})
