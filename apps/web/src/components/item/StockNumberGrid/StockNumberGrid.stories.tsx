import type { Meta, StoryObj } from '@storybook/react'
import { Package, PackageOpen } from 'lucide-react'
import { useState } from 'react'
import { QuantityStepper } from '@/components/item/QuantityStepper'
import { Button } from '@/components/ui/button'
import { StockNumberGrid, StockNumberRow } from '.'

const meta = {
  title: 'Components/Item/StockNumberGrid',
  component: StockNumberGrid,
  parameters: {
    layout: 'padded',
  },
} satisfies Meta<typeof StockNumberGrid>

export default meta
type Story = StoryObj<typeof meta>

function Stepper({ name, initial }: { name: string; initial: number }) {
  const [value, setValue] = useState(initial)
  return (
    <QuantityStepper
      value={value}
      onStep={setValue}
      step={1}
      decreaseLabel={`Decrease ${name}`}
      increaseLabel={`Increase ${name}`}
      inputProps={{
        'aria-label': name,
        value,
        onChange: (e) => setValue(Number(e.target.value) || 0),
      }}
    />
  )
}

// The rows of the quick edit dialog: Packed and Unpacked with Unpack and
// Pack in column 3, then Target and Refill with their hints.
export const QuickEditRows: Story = {
  render: () => (
    <StockNumberGrid>
      <StockNumberRow
        label={
          <>
            Packed <span className="text-xs font-normal">(bottle)</span>
          </>
        }
        control={<Stepper name="Packed (bottle)" initial={2} />}
        end={
          <Button
            type="button"
            variant="neutral-outline"
            size="sm"
            icon={<PackageOpen />}
          >
            Unpack
          </Button>
        }
      />
      <StockNumberRow
        label={
          <>
            Unpacked <span className="text-xs font-normal">(ml)</span>
          </>
        }
        control={<Stepper name="Unpacked (ml)" initial={250} />}
        end={
          <Button
            type="button"
            variant="neutral-outline"
            size="sm"
            icon={<Package />}
          >
            Pack
          </Button>
        }
      />
      <StockNumberRow
        label="Target"
        control={<Stepper name="Target quantity" initial={4} />}
        end={
          <span className="text-xs text-foreground-muted">
            The amount you want to keep.
          </span>
        }
      />
      <StockNumberRow
        label="Refill below"
        control={<Stepper name="Refill threshold" initial={1} />}
      />
    </StockNumberGrid>
  ),
}

// The bulk edit dialog: Reset in column 3 of a changed row, and an error
// across the whole row under it.
export const WithResetAndError: Story = {
  render: () => (
    <StockNumberGrid>
      <StockNumberRow
        label="Target quantity"
        control={<Stepper name="Target quantity" initial={0} />}
      />
      <StockNumberRow
        label="Refill threshold"
        control={<Stepper name="Refill threshold" initial={5} />}
        end={
          <Button type="button" variant="neutral-ghost" size="sm">
            Reset
          </Button>
        }
        below={
          <p className="text-sm text-status-error-foreground">
            Refill threshold must be less than or equal to target quantity.
          </p>
        }
      />
    </StockNumberGrid>
  ),
}
