import { act, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { FormLockProvider, useFormLock } from '@/components/shared/FormLock'
import { RadioGroup, RadioGroupItem } from './radio-group'

let finish: () => void = () => {}

function Demo() {
  const lock = useFormLock()
  return (
    <FormLockProvider lock={lock}>
      <button
        type="button"
        onClick={() =>
          lock.run(
            () =>
              new Promise<void>((resolve) => {
                finish = resolve
              }),
          )
        }
      >
        Save
      </button>
      <RadioGroup defaultValue="a" aria-label="Choice">
        <RadioGroupItem value="a" aria-label="A" />
        <RadioGroupItem value="b" aria-label="B" />
      </RadioGroup>
    </FormLockProvider>
  )
}

describe('RadioGroup', () => {
  it('user cannot change the choice while a save runs', async () => {
    // Given a radio group inside a form whose save is running
    render(<Demo />)
    expect(screen.getByRole('radio', { name: 'B' })).toBeEnabled()
    await act(async () => screen.getByRole('button', { name: 'Save' }).click())

    // Then every radio is disabled
    expect(screen.getByRole('radio', { name: 'A' })).toBeDisabled()
    expect(screen.getByRole('radio', { name: 'B' })).toBeDisabled()

    // And the radios work again after the save settles
    await act(async () => finish())
    expect(screen.getByRole('radio', { name: 'B' })).toBeEnabled()
  })
})
