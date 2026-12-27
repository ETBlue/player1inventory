import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CopyField } from '.'

// A made-up token. Never a real one.
const SECRET = 'p1i_pat_demoDEMOdemoDEMOdemoDEMOdemoDEMOdemoWxYz'

function renderSecret(onCopied = vi.fn()) {
  render(
    <CopyField
      label="Your token"
      value={SECRET}
      maskedValue="••••••••"
      copyLabel="Copy token"
      showLabel="Show token"
      onCopied={onCopied}
    />,
  )
  return { onCopied, user: userEvent.setup() }
}

function setClipboard(value: unknown) {
  Object.defineProperty(navigator, 'clipboard', { value, configurable: true })
}

afterEach(() => {
  Reflect.deleteProperty(document, 'execCommand')
})

describe('CopyField', () => {
  it('user sees a secret hidden at first, and nowhere on the page', () => {
    renderSecret()
    expect(screen.getByLabelText('Your token')).toHaveValue('••••••••')
    expect(document.body.innerHTML).not.toContain(SECRET)
  })

  it('user can show and hide the secret with the toggle', async () => {
    const { user } = renderSecret()
    const toggle = screen.getByRole('button', { name: 'Show token' })

    await user.click(toggle)
    expect(screen.getByLabelText('Your token')).toHaveValue(SECRET)
    expect(toggle).toHaveAttribute('aria-pressed', 'true')

    await user.click(toggle)
    expect(screen.getByLabelText('Your token')).toHaveValue('••••••••')
    expect(toggle).toHaveAttribute('aria-pressed', 'false')
  })

  it('user copies the real secret while it is hidden', async () => {
    const { user, onCopied } = renderSecret()
    // After `userEvent.setup()`, which puts its own clipboard stub in place
    const writeText = vi.fn(async () => {})
    setClipboard({ writeText })

    await user.click(screen.getByRole('button', { name: 'Copy token' }))

    expect(writeText).toHaveBeenCalledWith(SECRET)
    expect(onCopied).toHaveBeenCalledWith(true)
    // Still hidden after the copy
    expect(screen.getByLabelText('Your token')).toHaveValue('••••••••')
  })

  it('user copies the real secret on the fallback path too, and the focus stays on Copy', async () => {
    const { user } = renderSecret()
    // No Clipboard API: the old way, from a hidden text area
    setClipboard(undefined)
    let copied = ''
    Object.defineProperty(document, 'execCommand', {
      configurable: true,
      writable: true,
      value: () => {
        const area = document.activeElement as HTMLTextAreaElement
        copied = area.value.slice(area.selectionStart, area.selectionEnd)
        return true
      },
    })
    const copy = screen.getByRole('button', { name: 'Copy token' })

    await user.click(copy)

    expect(copied).toBe(SECRET)
    expect(copy).toHaveFocus()
  })

  it('user whose copy fails sees the real secret, selected, to copy by hand', async () => {
    const { user, onCopied } = renderSecret()
    // No Clipboard API and no execCommand: both ways fail
    setClipboard(undefined)

    await user.click(screen.getByRole('button', { name: 'Copy token' }))

    const field = screen.getByLabelText('Your token') as HTMLInputElement
    expect(onCopied).toHaveBeenCalledWith(false)
    expect(field).toHaveValue(SECRET)
    expect(field).toHaveFocus()
    expect(field.selectionStart).toBe(0)
    expect(field.selectionEnd).toBe(SECRET.length)
  })

  it('a value that is not a secret has no toggle', () => {
    render(
      <CopyField label="Server URL" value="https://x/mcp" copyLabel="Copy" />,
    )
    expect(screen.getByLabelText('Server URL')).toHaveValue('https://x/mcp')
    expect(screen.queryByRole('button', { name: /show/i })).toBeNull()
  })
})
