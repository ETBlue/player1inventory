import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { FormEvent } from 'react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { QuantityStepper } from './QuantityStepper'

// The component owns no state — value/onStep are controlled from outside, so
// every interactive test wraps it in a tiny stateful harness that mirrors how
// QuickUpdateDialog and (later) ItemForm actually drive it.
function Harness({
  initial,
  step,
  round,
  disabled,
  min,
  max,
  onStepSpy,
}: {
  initial: number
  step: number
  round?: (n: number) => number
  disabled?: boolean
  min?: number
  max?: number
  onStepSpy?: (next: number) => void
}) {
  const [value, setValue] = useState(initial)
  return (
    <QuantityStepper
      value={value}
      onStep={(next) => {
        onStepSpy?.(next)
        setValue(next)
      }}
      step={step}
      {...(round ? { round } : {})}
      {...(min !== undefined ? { min } : {})}
      {...(max !== undefined ? { max } : {})}
      decreaseLabel="Decrease quantity"
      increaseLabel="Increase quantity"
      {...(disabled !== undefined ? { disabled } : {})}
      inputProps={{ 'aria-label': 'Quantity', value, readOnly: true }}
    />
  )
}

const input = () => screen.getByRole('spinbutton', { name: 'Quantity' })
const decreaseButton = () =>
  screen.getByRole('button', { name: 'Decrease quantity' })
const increaseButton = () =>
  screen.getByRole('button', { name: 'Increase quantity' })

describe('QuantityStepper', () => {
  it('user cannot step above max: + clamps to it, then turns off', async () => {
    // Given a stepper at 1.5 with a step of 1 and a max of 2 (the move
    // dialog caps each field at the source's amount)
    const user = userEvent.setup()
    render(<Harness initial={1.5} step={1} max={2} />)

    // When the user clicks +
    await user.click(increaseButton())

    // Then the value stops at the max, and + is off
    expect(input()).toHaveValue(2)
    expect(increaseButton()).toBeDisabled()
  })

  it('user can step the value up by the given step', async () => {
    // Given a stepper at 2 with a step of 1
    const user = userEvent.setup()
    render(<Harness initial={2} step={1} />)

    // When the user clicks +
    await user.click(increaseButton())

    // Then the value rises by the step
    expect(input()).toHaveValue(3)
  })

  it('user can step the value down by the given step', async () => {
    // Given a stepper at 2 with a step of 1
    const user = userEvent.setup()
    render(<Harness initial={2} step={1} />)

    // When the user clicks −
    await user.click(decreaseButton())

    // Then the value falls by the step
    expect(input()).toHaveValue(1)
  })

  it('user sees the round normalizer applied to the stepped value', async () => {
    // Given a stepper whose step introduces floating-point drift
    // (0.1 + 0.2 === 0.30000000000000004 in JS) and a round function that
    // corrects it to one decimal place
    const user = userEvent.setup()
    render(
      <Harness
        initial={0.1}
        step={0.2}
        round={(n) => Math.round(n * 10) / 10}
      />,
    )

    // When the user clicks +
    await user.click(increaseButton())

    // Then the displayed value is the rounded one, not the raw float
    expect(input()).toHaveValue(0.3)
  })

  it('user is clamped at zero when a step would overshoot below it', async () => {
    // Given a stepper at 0.3 with a step of 1 — one decrease would go negative
    const user = userEvent.setup()
    render(<Harness initial={0.3} step={1} />)

    // When the user clicks −
    await user.click(decreaseButton())

    // Then the value clamps at 0 rather than going negative
    expect(input()).toHaveValue(0)
  })

  it('user sees the − button disabled when the value is already 0', () => {
    // Given a stepper already at 0
    render(<Harness initial={0} step={1} />)

    // Then − is disabled but + is not
    expect(decreaseButton()).toBeDisabled()
    expect(increaseButton()).not.toBeDisabled()
  })

  it('user sees both buttons disabled when the disabled prop is set', () => {
    // Given a stepper at a nonzero value, explicitly disabled
    render(<Harness initial={5} step={1} disabled={true} />)

    // Then both + and − are disabled, even though the value is not 0
    expect(decreaseButton()).toBeDisabled()
    expect(increaseButton()).toBeDisabled()
  })

  it('user sees inputProps win over the component defaults', () => {
    // Given a caller that overrides className via inputProps
    render(
      <QuantityStepper
        value={4}
        onStep={() => {}}
        step={1}
        decreaseLabel="Decrease quantity"
        increaseLabel="Increase quantity"
        inputProps={{
          'aria-label': 'Quantity',
          value: 4,
          readOnly: true,
          className: 'custom-input-class',
        }}
      />,
    )

    // Then the caller's className wins over the default
    // ("h-7 rounded-none text-right"), while the component's own fixed
    // attributes (type, min) are still present
    const el = input()
    expect(el).toHaveClass('custom-input-class')
    expect(el).not.toHaveClass('rounded-none')
    expect(el).toHaveAttribute('type', 'number')
    expect(el).toHaveAttribute('min', '0')
  })

  // Important 2 of the 2026-08-27 review: `size` pairs the buttons' Button
  // `size` with the input's default height, so a caller with a taller input
  // (ItemForm) gets a flush, equal-height joined group instead of a 32px
  // input flanked by 28px buttons. Asserted via class names, the same way
  // the `inputProps` test above pins the input's default className.
  it('defaults to size="sm" — icon-sm buttons (h-7 w-7) over an h-7 input', () => {
    render(<Harness initial={2} step={1} />)

    expect(decreaseButton()).toHaveClass('h-7', 'w-7')
    expect(increaseButton()).toHaveClass('h-7', 'w-7')
    expect(input()).toHaveClass('h-7')
    expect(input()).not.toHaveClass('h-8')
  })

  it('size="default" gives icon buttons (h-8 w-8) over an h-8 input', () => {
    render(
      <QuantityStepper
        value={2}
        onStep={() => {}}
        step={1}
        size="default"
        decreaseLabel="Decrease quantity"
        increaseLabel="Increase quantity"
        inputProps={{ 'aria-label': 'Quantity', value: 2, readOnly: true }}
      />,
    )

    expect(decreaseButton()).toHaveClass('h-8', 'w-8')
    expect(increaseButton()).toHaveClass('h-8', 'w-8')
    expect(input()).toHaveClass('h-8')
    expect(input()).not.toHaveClass('h-7')
  })

  // Regression guard for the "stepper submits the enclosing form" bug found
  // in E2E (Task 4 / Minor 7 of the 2026-08-27 review): both buttons must be
  // type="button", or an untyped <button> inside a real <form> defaults to
  // type="submit" and a stepper click fires the form's native submit event.
  it('both stepper buttons are type="button"', () => {
    render(<Harness initial={2} step={1} />)

    expect(decreaseButton()).toHaveAttribute('type', 'button')
    expect(increaseButton()).toHaveAttribute('type', 'button')
  })

  it('user clicking a stepper button inside a form does not submit it', async () => {
    // Given a stepper rendered inside a real <form>, the way ItemForm does
    const user = userEvent.setup()
    const handleSubmit = vi.fn((e: FormEvent) => e.preventDefault())
    render(
      <form onSubmit={handleSubmit}>
        <Harness initial={2} step={1} />
      </form>,
    )

    // When the user clicks + and then −
    await user.click(increaseButton())
    await user.click(decreaseButton())

    // Then the form's submit handler is never called
    expect(handleSubmit).not.toHaveBeenCalled()
  })

  it('user sees the decrease/increase aria-labels the caller passed', () => {
    // Given a stepper with caller-specified labels
    render(
      <QuantityStepper
        value={2}
        onStep={() => {}}
        step={1}
        decreaseLabel="Decrease refill threshold"
        increaseLabel="Increase refill threshold"
        inputProps={{ 'aria-label': 'Refill', value: 2, readOnly: true }}
      />,
    )

    // Then the buttons carry exactly those labels
    expect(
      screen.getByRole('button', { name: 'Decrease refill threshold' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Increase refill threshold' }),
    ).toBeInTheDocument()
  })

  describe('with a min (the consume amount, plan task Q.4)', () => {
    // Two decimal places, like the consume amount's own rounding.
    const toCents = (n: number) => Math.round(n * 100) / 100

    it('user cannot step below min', async () => {
      // Given a stepper at 0.05 with a step of 0.1 and a min of 0.01
      const user = userEvent.setup()
      const onStep = vi.fn()
      render(
        <Harness
          initial={0.05}
          step={0.1}
          min={0.01}
          round={toCents}
          onStepSpy={onStep}
        />,
      )

      // Then − is off, because one step would go below the min
      expect(decreaseButton()).toBeDisabled()
      expect(increaseButton()).not.toBeDisabled()

      // And a press changes nothing
      await user.click(decreaseButton())
      expect(onStep).not.toHaveBeenCalled()
      expect(input()).toHaveValue(0.05)
    })

    it('user sees − on at min + step', async () => {
      // Given a stepper at 0.11 with a step of 0.1 and a min of 0.01
      const user = userEvent.setup()
      render(<Harness initial={0.11} step={0.1} min={0.01} round={toCents} />)

      // Then − is on (0.11 − 0.1 is 0.01, which is allowed)
      expect(decreaseButton()).not.toBeDisabled()

      // When the user presses it
      await user.click(decreaseButton())

      // Then the value is the min
      expect(input()).toHaveValue(0.01)
    })

    it('user cannot step 30 down by 50, and the value stays 30', async () => {
      // Given a stepper at 30 with a step of 50 and a min of 0.01
      const user = userEvent.setup()
      const onStep = vi.fn()
      render(
        <Harness
          initial={30}
          step={50}
          min={0.01}
          round={toCents}
          onStepSpy={onStep}
        />,
      )

      // Then − is off: it does not clamp 30 to 0.01
      expect(decreaseButton()).toBeDisabled()

      // When the user presses it anyway
      await user.click(decreaseButton())

      // Then nothing is stepped and the value stays 30
      expect(onStep).not.toHaveBeenCalled()
      expect(input()).toHaveValue(30)
    })

    it('user can step 50.01 down by 50 to 0.01', async () => {
      // Given a stepper at 50.01 with a step of 50 and a min of 0.01.
      // 50.01 − 50 is 0.00999999999999801 in JavaScript, so the check must
      // use the rounded value
      const user = userEvent.setup()
      render(<Harness initial={50.01} step={50} min={0.01} round={toCents} />)

      // When the user presses −
      expect(decreaseButton()).not.toBeDisabled()
      await user.click(decreaseButton())

      // Then the value is the min
      expect(input()).toHaveValue(0.01)
    })
  })
})

describe('QuantityStepper with Mixed values', () => {
  it('user sees the "Mixed" placeholder and hears it as the description', () => {
    // Given the picked items hold different numbers (bulk edit, design B9)
    render(
      <>
        <QuantityStepper
          value={0}
          onStep={vi.fn()}
          step={1}
          decreaseLabel="Decrease target"
          increaseLabel="Increase target"
          mixed
          inputProps={{
            'aria-label': 'Target',
            value: '',
            onChange: vi.fn(),
            'aria-describedby': 'note',
          }}
        />
        <p id="note">Only at Home.</p>
      </>,
    )

    // Then the empty field says "Mixed", and so does its description,
    // after the caller's own note
    const input = screen.getByRole('spinbutton', { name: 'Target' })
    expect(input).toHaveAttribute('placeholder', 'Mixed')
    expect(input).toHaveAccessibleDescription('Only at Home. Mixed')
  })

  it('user sees the caller placeholder without the prop', () => {
    render(
      <QuantityStepper
        value={1}
        onStep={vi.fn()}
        step={1}
        decreaseLabel="Decrease target"
        increaseLabel="Increase target"
        inputProps={{ 'aria-label': 'Target', placeholder: '0' }}
      />,
    )
    const input = screen.getByRole('spinbutton', { name: 'Target' })
    expect(input).toHaveAttribute('placeholder', '0')
    expect(input).not.toHaveAccessibleDescription()
  })
})
