import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Link } from '@/types'
import { CartDescriptionEditor, type CartDescriptionPatch } from '.'

const MAP: Link = {
  url: 'https://maps.example.com/home',
  kind: 'website',
  title: 'Map',
}

function setup({
  description = 'Main street',
  links = [MAP],
  saves = true,
}: {
  description?: string | undefined
  links?: Link[]
  saves?: boolean
} = {}) {
  const onSave = vi.fn(async (_patch: CartDescriptionPatch) => saves)
  const onClose = vi.fn()
  const onDirtyChange = vi.fn()
  const ui = (text: string | undefined, list: Link[]) => (
    <CartDescriptionEditor
      vendor="Costco"
      location="Home"
      initialDescription={text}
      initialLinks={list}
      onSave={onSave}
      onClose={onClose}
      onDirtyChange={onDirtyChange}
    />
  )
  const view = render(ui(description, links))
  return {
    onSave,
    onClose,
    onDirtyChange,
    user: userEvent.setup(),
    unmount: view.unmount,
    /** The stored values change while the editor is open. */
    stored: (text: string | undefined, list: Link[]) =>
      view.rerender(ui(text, list)),
  }
}

/** The next save stays open until the returned function ends it. */
function holdSave(onSave: ReturnType<typeof setup>['onSave']) {
  let end = (_saved: boolean) => {}
  onSave.mockImplementationOnce(
    () =>
      new Promise<boolean>((resolve) => {
        end = resolve
      }),
  )
  return (saved: boolean) => act(async () => end(saved))
}

const text = () => screen.getByLabelText('Description')
const save = () =>
  screen.getByRole('button', { name: 'Save the description of Costco at Home' })
const cancel = () =>
  screen.getByRole('button', {
    name: 'Cancel the description of Costco at Home',
  })

describe('CartDescriptionEditor', () => {
  it('user can change only the text, and only the text is saved', async () => {
    const { user, onSave, onClose } = setup()
    expect(text()).toHaveFocus()

    await user.clear(text())
    await user.type(text(), 'Second floor')
    await user.click(save())

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(onSave.mock.calls).toEqual([[{ description: 'Second floor' }]])
  })

  it('user can change only a link, and only the links are saved', async () => {
    const { user, onSave } = setup()

    await user.type(
      screen.getByRole('textbox', { name: 'URL of link 1' }),
      '/b',
    )
    await user.click(save())

    expect(onSave.mock.calls).toEqual([
      [{ links: [{ ...MAP, url: 'https://maps.example.com/home/b' }] }],
    ])
  })

  it('user can clear both the text and the links', async () => {
    const { user, onSave, onClose } = setup()

    await user.clear(text())
    await user.click(screen.getByRole('button', { name: 'Remove link 1' }))
    await user.click(save())

    expect(onSave.mock.calls).toEqual([[{ description: '', links: [] }]])
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
  })

  it('a new link has a kind, because the server asks for one', async () => {
    const { user, onSave } = setup({ links: [] })

    await user.click(screen.getByRole('button', { name: 'Add link' }))
    await user.type(
      screen.getByRole('textbox', { name: 'URL of link 1' }),
      'https://example.com',
    )
    await user.click(save())

    expect(onSave.mock.calls).toEqual([
      [{ links: [{ url: 'https://example.com', kind: 'website' }] }],
    ])
  })

  it('user closes the editor with no save when nothing changed', async () => {
    // Given a space at the end and an empty link row: the same when stored
    const { user, onSave, onClose, onDirtyChange } = setup()
    await user.type(text(), ' ')
    await user.click(screen.getByRole('button', { name: 'Add link' }))

    // When the user presses Save
    await user.click(save())

    // Then nothing is written, and there was never anything to lose
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onSave).not.toHaveBeenCalled()
    expect(onDirtyChange).not.toHaveBeenCalledWith(true)
  })

  it('Save is off over 1000 characters', async () => {
    const { user } = setup({ description: 'a'.repeat(1000) })
    expect(save()).toBeEnabled()
    await user.type(text(), 'b')
    expect(save()).toBeDisabled()
  })

  it('Save is off with a broken link, and the broken link counts as unsaved', async () => {
    const { user, onDirtyChange } = setup({ links: [] })
    await user.click(screen.getByRole('button', { name: 'Add link' }))
    expect(save()).toBeEnabled()

    await user.type(
      screen.getByRole('textbox', { name: 'URL of link 1' }),
      'maps',
    )

    expect(save()).toBeDisabled()
    expect(onDirtyChange).toHaveBeenLastCalledWith(true)
  })

  it('user sees that the address is missing when a link has only a title', async () => {
    // Given a new link with a title and no address
    const { user, onSave, onClose, onDirtyChange } = setup()
    await user.click(screen.getByRole('button', { name: 'Add link' }))
    await user.click(screen.getByRole('combobox', { name: 'Title of link 2' }))
    await user.click(await screen.findByRole('option', { name: 'Custom' }))
    await user.type(
      screen.getByRole('textbox', { name: 'Custom title of link 2' }),
      'Parking',
    )

    // Then the editor says so, Save is off, and the row counts as unsaved
    const message =
      'Link 2 has a title but no address. Type the address, or remove the link.'
    expect(screen.getByText(message)).toBeInTheDocument()
    expect(save()).toBeDisabled()
    expect(onDirtyChange).toHaveBeenLastCalledWith(true)
    await user.keyboard('{Enter}')
    expect(onSave).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()

    // When the user types the address
    await user.type(
      screen.getByRole('textbox', { name: 'URL of link 2' }),
      'https://example.com/p',
    )

    // Then the message goes, and the link is saved
    expect(screen.queryByText(message)).toBeNull()
    await user.click(save())
    expect(onSave.mock.calls).toEqual([
      [
        {
          links: [
            MAP,
            {
              url: 'https://example.com/p',
              kind: 'website',
              title: 'Parking',
            },
          ],
        },
      ],
    ])
  })

  it('user who clears the address of a link with a title sees that it is missing', async () => {
    const { user } = setup()
    expect(save()).toBeEnabled()
    await user.clear(screen.getByRole('textbox', { name: 'URL of link 1' }))
    expect(
      screen.getByText(/^Link 1 has a title but no address\./),
    ).toBeInTheDocument()
    expect(save()).toBeDisabled()
  })

  it('a refused save keeps the draft open', async () => {
    const { user, onSave, onClose } = setup({ saves: false })
    await user.type(text(), '!')
    await user.click(save())

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(save()).toBeEnabled())
    expect(onClose).not.toHaveBeenCalled()
    expect(text()).toHaveValue('Main street!')
  })

  it('user keeps the text typed while a save runs, and a second save sends it', async () => {
    // Given a save that is still running
    const { user, onSave, onClose, onDirtyChange } = setup()
    const finish = holdSave(onSave)
    await user.type(text(), ' 1')
    await user.keyboard('{Control>}{Enter}{/Control}')
    expect(onSave).toHaveBeenCalledTimes(1)

    // When the user types more, and then the save ends
    await user.type(text(), ', level 2')
    await finish(true)

    // Then the editor stays open with the newer text, still unsaved
    await waitFor(() => expect(save()).toBeEnabled())
    expect(onClose).not.toHaveBeenCalled()
    expect(text()).toHaveValue('Main street 1, level 2')
    expect(text()).toHaveFocus()
    expect(onDirtyChange).toHaveBeenLastCalledWith(true)

    // And a second save sends it, then the editor closes
    await user.click(save())
    expect(onSave.mock.calls).toEqual([
      [{ description: 'Main street 1' }],
      [{ description: 'Main street 1, level 2' }],
    ])
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
  })

  it('user who changes a link while the text is saved sends only the links next', async () => {
    // Given a running save of the text
    const { user, onSave, onClose, onDirtyChange } = setup()
    const finish = holdSave(onSave)
    await user.type(text(), '!')
    await user.click(save())
    const url = screen.getByRole('textbox', { name: 'URL of link 1' })
    await user.type(url, '/b')
    await finish(true)
    await waitFor(() => expect(save()).toBeEnabled())

    // Then taking the link change back leaves nothing unsaved: the draft is
    // compared with the saved text, not with the text at the start
    await user.type(url, '{Backspace}{Backspace}')
    expect(onDirtyChange).toHaveBeenLastCalledWith(false)

    // And a new link change is saved alone
    await user.type(url, '/c')
    await user.click(save())
    expect(onSave.mock.calls).toEqual([
      [{ description: 'Main street!' }],
      [{ links: [{ ...MAP, url: `${MAP.url}/c` }] }],
    ])
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
  })

  it('the editor closes when only a space was typed while the save ran', async () => {
    const { user, onSave, onClose } = setup()
    const finish = holdSave(onSave)
    await user.type(text(), '!')
    await user.click(save())
    await user.type(text(), ' ')
    await finish(true)
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
  })

  it('a change of the stored values does not reset the draft, nor what is sent', async () => {
    // Given a draft of the text
    const { user, stored, onSave } = setup()
    await user.type(text(), '!')

    // When another person changes the text and the links
    stored('Their text', [])

    // Then the draft stays, and a save does not send the old links
    expect(text()).toHaveValue('Main street!')
    expect(screen.getByRole('textbox', { name: 'URL of link 1' })).toHaveValue(
      MAP.url,
    )
    await user.click(save())
    expect(onSave.mock.calls).toEqual([[{ description: 'Main street!' }]])
  })

  it('reports an unsaved draft, and no draft when it closes', async () => {
    const { user, onDirtyChange, onClose, unmount } = setup()
    expect(onDirtyChange).toHaveBeenLastCalledWith(false)
    await user.type(text(), '!')
    expect(onDirtyChange).toHaveBeenLastCalledWith(true)

    await user.click(cancel())
    expect(onClose).toHaveBeenCalledTimes(1)
    unmount()
    expect(onDirtyChange).toHaveBeenLastCalledWith(false)
  })
})
