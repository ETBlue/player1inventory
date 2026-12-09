import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { DialogSaveButton } from '.'

function Harness({ onSubmit }: { onSubmit: () => void }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  return (
    <>
      <form
        id="the-form"
        onSubmit={(e) => {
          e.preventDefault()
          onSubmit()
        }}
      >
        <DialogSaveButton
          footerSlot={slot}
          form="the-form"
          disabled={false}
          isLoading={false}
        />
      </form>
      <footer data-testid="footer" ref={setSlot} />
    </>
  )
}

describe('DialogSaveButton', () => {
  it('renders Save in the footer, not in the form, and a click submits the form', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()
    render(<Harness onSubmit={onSubmit} />)

    const save = await screen.findByRole('button', { name: 'Save' })
    expect(screen.getByTestId('footer')).toContainElement(save)
    expect(save.closest('form')).toBeNull()
    expect(save).toHaveAttribute('type', 'submit')
    expect(save).toHaveAttribute('form', 'the-form')

    await user.click(save)
    expect(onSubmit).toHaveBeenCalledOnce()
  })

  it('renders nothing while the footer is not there yet', () => {
    render(
      <DialogSaveButton
        footerSlot={null}
        form="x"
        disabled={false}
        isLoading={false}
      />,
    )
    expect(screen.queryByRole('button')).toBeNull()
  })
})
