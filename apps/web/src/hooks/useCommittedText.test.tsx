import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { useCommittedText } from './useCommittedText'

// A controlled field that shows what a list would filter on
function Field() {
  const [text, setText] = useState('mi')
  const { committed, compositionProps } = useCommittedText(text)
  return (
    <>
      <input
        aria-label="Name"
        value={text}
        onChange={(e) => setText(e.target.value)}
        {...compositionProps}
      />
      <output>{committed}</output>
    </>
  )
}

const box = () => screen.getByRole('textbox', { name: 'Name' })
const committed = () => screen.getByRole('status').textContent

describe('useCommittedText', () => {
  it('follows every key when no IME composes', () => {
    render(<Field />)
    fireEvent.change(box(), { target: { value: 'mil' } })
    expect(committed()).toBe('mil')
  })

  it('keeps the text from before the composition until it ends (Chrome order)', () => {
    render(<Field />)
    fireEvent.compositionStart(box())
    fireEvent.change(box(), { target: { value: 'miㄋㄧ' } })
    expect(box()).toHaveValue('miㄋㄧ')
    expect(committed()).toBe('mi')

    // Chrome: the last change comes before compositionend
    fireEvent.change(box(), { target: { value: 'mi牛' } })
    fireEvent.compositionEnd(box())
    expect(committed()).toBe('mi牛')
  })

  it('takes the picked text when the last change comes after compositionend (Safari order)', () => {
    render(<Field />)
    fireEvent.compositionStart(box())
    fireEvent.change(box(), { target: { value: 'miㄋㄧ' } })
    fireEvent.compositionEnd(box())
    fireEvent.change(box(), { target: { value: 'mi牛' } })
    expect(committed()).toBe('mi牛')
  })
})
