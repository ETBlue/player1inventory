import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ItemStockSummary } from '@/components/item/ItemStockSummary'
import { QuantityStepper } from '@/components/item/QuantityStepper'
import {
  StockNumberGrid,
  StockNumberRow,
} from '@/components/item/StockNumberGrid'
import { FormLockProvider, useFormLock } from '@/components/shared/FormLock'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogMain,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  useAppLanguage,
  useDisplayName,
  useUnitName,
} from '@/hooks/useDisplayName'
import { rowUnitNames } from '@/lib/catalogNameRows'
import { formatDate } from '@/lib/formatDate'
import { joinItemStock, stripStockFields } from '@/lib/itemStock'
import { isStockChangedError, moveDatePreview } from '@/lib/moveStock'
import { roundToStep } from '@/lib/quantityUtils'
import { pressOnEnter } from '@/lib/submitShortcut'
import { cn } from '@/lib/utils'
import {
  type ItemStock,
  inferExpirationMode,
  isConsumable,
  isStockActive,
  type MoveDateChoice,
  type PantryItem,
} from '@/types'

// The "Move stock" dialog (move stock design
// `docs/features/locations/2026-12-28-move-stock-design.md`, 5.2; design guide
// *Components › Dialog*, *The move stock dialog*). It shows; the caller
// (`MoveStockAction`) reads the rows and sends the move.
//
// Two directions (owner request 2027-01-01): out of the picked place (the
// other place is the target) or into it (the other place is the source).
// Every other rule is the same, with source and target swapped.

/** Out of the picked place, or into it. */
export type MoveDirection = 'out' | 'in'

/** One place of the dialog: the picked place, or a location in a list. */
export interface MovePlace {
  locationId: string
  /** The path, "House › Go bag": the lists and the fixed row. */
  label: string
  /** The location's own name, as stored: for a sentence. */
  name: string
  /** The item's row there. `undefined` = it never held the item. */
  stock?: ItemStock | undefined
  /**
   * The last purchase date there ("days from purchase" items). `undefined`
   * = not read yet; `null` = none.
   */
  purchaseDate?: Date | null | undefined
}

/** What Move hands over. The caller adds the item and the base times. */
export interface MoveStockRequest {
  fromLocationId: string
  toLocationId: string
  packedQuantity: number
  unpackedQuantity: number
  dateChoice?: MoveDateChoice
  newTargetQuantity?: number
  newRefillThreshold?: number
  makeActive?: boolean
}

export interface MoveStockDialogProps {
  /** The item; its units and expiry settings. */
  item: PantryItem
  /**
   * The picked place (the quick edit's place, the Stock tab's page). The
   * source when moving out, the target when moving in.
   */
  place: MovePlace
  direction: MoveDirection
  /** The directions that are possible. The button of any other is off, with a line that says why. */
  directions: readonly MoveDirection[]
  onDirectionChange: (direction: MoveDirection) => void
  /** "Move to" (out): every place the person may change, the picked one left out. */
  targets: MovePlace[]
  /** "Move from" (in): the places in `targets` that hold some of the item. */
  sources: MovePlace[]
  /**
   * The place the person picked in the list of this direction, or `null`
   * before a pick. With `null`, "Move from" shows the first place of
   * `sources` (`shownOtherId`).
   */
  otherId: string | null
  onOtherChange: (locationId: string) => void
  isOpen: boolean
  onClose: () => void
  /** Rejects when the move is refused. The dialog stays open then. */
  onMove: (request: MoveStockRequest) => Promise<void>
}

/**
 * The place the select shows. "Move from" starts on the first place in the
 * list that holds stock, so the person does not have to pick one first
 * (owner review of #774, round 3). A place the person picked always wins.
 * "Move to" has no start place: the person picks where the stock goes.
 * The place is worked out on each render, not stored, so when the rows of
 * the other places come late, the first one shows as soon as it arrives.
 */
export function shownOtherId(
  direction: MoveDirection,
  otherId: string | null,
  sources: readonly MovePlace[],
): string | null {
  if (otherId !== null) return otherId
  return direction === 'in' ? (sources[0]?.locationId ?? null) : null
}

function withStock(item: PantryItem, stock: ItemStock | undefined) {
  if (!stock) return null
  return joinItemStock(stripStockFields(item), stock, stock.locationId)
}

export function MoveStockDialog({
  item,
  place,
  direction,
  directions,
  onDirectionChange,
  targets,
  sources,
  otherId,
  onOtherChange,
  isOpen,
  onClose,
  onMove,
}: MoveStockDialogProps) {
  const { t } = useTranslation()
  const displayName = useDisplayName()
  const language = useAppLanguage()
  const { unit, defaultPackageUnit, packageUnit } = useUnitName()
  const lock = useFormLock()
  const locked = lock.locked
  const moveButtonRef = useRef<HTMLButtonElement>(null)

  const [packed, setPacked] = useState(0)
  const [unpacked, setUnpacked] = useState(0)
  const [choice, setChoice] = useState<MoveDateChoice>('EARLIEST')
  const [newTarget, setNewTarget] = useState(0)
  const [newRefill, setNewRefill] = useState(0)
  const [makeActive, setMakeActive] = useState(false)
  const [error, setError] = useState<'changed' | 'failed' | null>(null)

  const moveOut = direction === 'out'
  const others = moveOut ? targets : sources
  const shownId = shownOtherId(direction, otherId, sources)
  const other = others.find((p) => p.locationId === shownId) ?? null
  const source = moveOut ? place : other
  const target = moveOut ? other : place
  const sourceStock = source?.stock

  // Fresh values each time the dialog opens. The amounts also start again
  // when the source changes (they are capped by it); the date choice and
  // the new-row fields when the target changes (they belong to one target).
  const sourceKey = `${direction}:${source?.locationId ?? ''}`
  const targetKey = `${direction}:${target?.locationId ?? ''}`
  const [wasOpen, setWasOpen] = useState(isOpen)
  const [seededSource, setSeededSource] = useState(sourceKey)
  const [seededTarget, setSeededTarget] = useState(targetKey)
  if ((isOpen && !wasOpen) || sourceKey !== seededSource) {
    setSeededSource(sourceKey)
    setPacked(0)
    setUnpacked(0)
    setError(null)
  }
  if (isOpen !== wasOpen || targetKey !== seededTarget) {
    setWasOpen(isOpen)
    setSeededTarget(targetKey)
    setChoice('EARLIEST')
    setNewTarget(0)
    setNewRefill(0)
    setMakeActive(false)
  }

  const name = displayName(item)
  const consumable = isConsumable(item)

  // The units, as quick edit shows them
  const packedUnit = packageUnit(item) || defaultPackageUnit
  const measurementUnit = unit(rowUnitNames(item, 'measurementUnit'))
  const trackingUnit =
    consumable && item.targetUnit === 'measurement'
      ? measurementUnit || packedUnit
      : packedUnit
  const step = item.consumeAmount > 0 ? item.consumeAmount : 1
  // Before a source is picked ("into"), nothing can be moved
  const maxPacked = sourceStock?.packedQuantity ?? 0
  // A move never opens a package; a non-consumable item has no opened stock
  const maxUnpacked = consumable ? (sourceStock?.unpackedQuantity ?? 0) : 0
  const nothing = packed === 0 && unpacked === 0
  const tooMuch = packed > maxPacked || unpacked > maxUnpacked

  // The date part (design 2.3)
  const mode = inferExpirationMode({
    ...(item.expirationMode ? { expirationMode: item.expirationMode } : {}),
    ...(item.estimatedDueDays != null
      ? { estimatedDueDays: item.estimatedDueDays }
      : {}),
    ...(sourceStock?.dueDate ? { dueDate: sourceStock.dueDate } : {}),
  })
  const targetHolds =
    !!target?.stock &&
    (target.stock.packedQuantity > 0 || target.stock.unpackedQuantity > 0)
  const datesKnown =
    mode !== 'days from purchase' ||
    (source?.purchaseDate !== undefined &&
      (target?.stock === undefined || target.purchaseDate !== undefined))
  const preview =
    source && target && consumable && datesKnown
      ? moveDatePreview({
          mode,
          estimatedDueDays: item.estimatedDueDays,
          targetHolds,
          targetDate:
            mode === 'date'
              ? (target.stock?.dueDate ?? null)
              : (target.purchaseDate ?? null),
          movedDate:
            mode === 'date'
              ? (sourceStock?.dueDate ?? null)
              : (source.purchaseDate ?? null),
        })
      : { kind: 'none' as const }
  const dateText = (date: Date | null) =>
    date
      ? formatDate(date, language, { utc: mode === 'date' })
      : t('items.moveStock.noDate')

  const isNew = !!target && !target.stock
  const isInactive = !!target?.stock && !isStockActive(target.stock)
  const canMove = !!source && !!target && !nothing && !tooMuch && !locked

  async function handleMove() {
    if (!source || !target || !canMove) return
    setError(null)
    await lock.run(async () => {
      try {
        await onMove({
          fromLocationId: source.locationId,
          toLocationId: target.locationId,
          packedQuantity: packed,
          unpackedQuantity: unpacked,
          ...(preview.kind === 'ask' ? { dateChoice: choice } : {}),
          ...(isNew
            ? { newTargetQuantity: newTarget, newRefillThreshold: newRefill }
            : {}),
          ...(isInactive && makeActive ? { makeActive: true } : {}),
        })
      } catch (err) {
        // The amounts stay; the rows above show the new stock (design
        // guide, *Patterns › Editing together*, rule 3)
        setError(isStockChangedError(err) ? 'changed' : 'failed')
      }
    })
  }

  // What a place holds now, as an item card shows it (its path, the
  // numbers and the bar). A location path: never `capitalize`. `null` for a
  // place that never held the item.
  const placeSummary = (shown: MovePlace | null) => {
    const row = shown ? withStock(item, shown.stock) : null
    if (!shown || !row) return null
    return (
      <ItemStockSummary
        item={row}
        nameAs="span"
        name={<span className="normal-case">{shown.label}</span>}
      />
    )
  }
  const placeCard = (shown: MovePlace | null) => {
    const summary = placeSummary(shown)
    if (!summary) return null
    return (
      <div className="rounded-md border border-accessory-default px-3 py-2">
        {summary}
      </div>
    )
  }
  // The place of this direction's list: a select whose trigger shows the
  // picked place as its card, so its name shows once (owner review of #774,
  // round 2). A place that never held the item shows its path only.
  const otherSelect = (id: string, label: string) => (
    <>
      <Label htmlFor={id}>{label}</Label>
      <Select
        value={other?.locationId ?? ''}
        onValueChange={onOtherChange}
        disabled={locked}
      >
        <SelectTrigger
          id={id}
          className={cn(
            'normal-case',
            // The card is taller than one line: the caret sits in the
            // middle of it (owner review of #774, round 3)
            other &&
              'h-auto items-center gap-2 py-2 text-left [&>span]:line-clamp-none [&>span]:min-w-0 [&>span]:flex-1',
          )}
        >
          <SelectValue placeholder={t('items.moveStock.toPlaceholder')}>
            {other ? (
              <span className="block min-w-0">
                {placeSummary(other) ?? other.label}
              </span>
            ) : undefined}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {others.map((p) => (
            <SelectItem
              key={p.locationId}
              value={p.locationId}
              className="normal-case"
            >
              {p.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </>
  )
  // A direction that is not possible stays on screen, off, and names the
  // line that says why (design guide *Patterns › Permissions*,
  // *Accessibility*)
  const directionOff = (value: MoveDirection) => !directions.includes(value)
  const offReason = directionOff('out')
    ? t('items.moveStock.outNotPossible', { item: name, location: place.name })
    : directionOff('in')
      ? t('items.moveStock.inNotPossible', { item: name })
      : null
  const directionButton = (value: MoveDirection, key: string) => (
    <Button
      type="button"
      size="sm"
      aria-pressed={direction === value}
      variant={direction === value ? 'neutral' : 'neutral-outline'}
      disabled={locked || directionOff(value)}
      {...(directionOff(value)
        ? { 'aria-describedby': 'moveStockDirectionOff' }
        : {})}
      onClick={() => direction !== value && onDirectionChange(value)}
      className={cn(
        'min-w-0 flex-1',
        value === 'out'
          ? 'rounded-tr-none rounded-br-none'
          : 'rounded-tl-none rounded-bl-none -ml-px',
      )}
    >
      {/* A location name: never `capitalize` */}
      <span className="truncate normal-case">
        {t(key, { location: place.name })}
      </span>
    </Button>
  )

  return (
    <FormLockProvider lock={lock}>
      <Dialog
        open={isOpen}
        onOpenChange={(open) => !open && !locked && onClose()}
      >
        <DialogContent className="flex flex-col max-h-[calc(100%-2rem)]">
          <DialogHeader>
            <DialogTitle>
              {t('items.moveStock.title', { item: '' })}
              <span className="capitalize">{name}</span>
            </DialogTitle>
          </DialogHeader>
          <DialogMain
            className="m-0 px-4 py-3 overflow-y-auto min-h-0 flex-1 space-y-4"
            onKeyDown={pressOnEnter(moveButtonRef)}
          >
            {/* Out of the picked place, or into it: two buttons, always
              shown; one that is not possible is off, with a line that says
              why (design guide *Components › Dialog*, *The move stock
              dialog*) */}
            <div className="space-y-1">
              <fieldset
                aria-label={t('items.moveStock.direction')}
                className="flex min-w-0 items-center"
              >
                {directionButton('out', 'items.moveStock.directionOut')}
                {directionButton('in', 'items.moveStock.directionIn')}
              </fieldset>
              {offReason && (
                <p
                  id="moveStockDirectionOff"
                  className="text-xs text-foreground-muted"
                >
                  {offReason}
                </p>
              )}
            </div>

            {/* From: the picked place (out), or a select of the places that
              hold the item (in) */}
            <section className="space-y-1">
              {moveOut ? (
                <>
                  <p className="text-sm font-medium">
                    {t('items.moveStock.from')}
                  </p>
                  {placeCard(place)}
                </>
              ) : (
                otherSelect('moveStockFrom', t('items.moveStock.fromSelect'))
              )}
            </section>

            {/* To: a select of every place the person may change (out), or
              the picked place (in) */}
            <section className="space-y-1">
              {moveOut ? (
                otherSelect('moveStockTo', t('items.moveStock.to'))
              ) : (
                <>
                  <p className="text-sm font-medium">
                    {t('items.moveStock.toFixed')}
                  </p>
                  {placeCard(place)}
                </>
              )}
            </section>

            {/* The amount: the same two fields as quick edit, capped */}
            <StockNumberGrid>
              <StockNumberRow
                label={
                  <>
                    {consumable
                      ? t('pantry.quickUpdate.packedLabel')
                      : t('pantry.quickUpdate.amountLabel')}{' '}
                    <span className="text-xs font-normal">({packedUnit})</span>
                  </>
                }
                control={
                  <QuantityStepper
                    value={packed}
                    onStep={setPacked}
                    step={1}
                    max={maxPacked}
                    disabled={locked}
                    decreaseLabel={
                      consumable
                        ? t('pantry.quickUpdate.decreasePacked')
                        : t('pantry.quickUpdate.decreaseAmount')
                    }
                    increaseLabel={
                      consumable
                        ? t('pantry.quickUpdate.increasePacked')
                        : t('pantry.quickUpdate.increaseAmount')
                    }
                    inputProps={{
                      'aria-label': t(
                        consumable
                          ? 'pantry.quickUpdate.packedField'
                          : 'pantry.quickUpdate.amountField',
                        { unit: packedUnit },
                      ),
                      value: packed,
                      max: maxPacked,
                      readOnly: locked,
                      onChange: (e) => {
                        const parsed = Number.parseFloat(e.target.value)
                        setPacked(Number.isNaN(parsed) ? 0 : parsed)
                      },
                      onBlur: (e) => {
                        const parsed = Number.parseFloat(e.target.value)
                        const value = Number.isNaN(parsed) ? 0 : parsed
                        setPacked(
                          Math.min(
                            maxPacked,
                            Math.max(0, consumable ? value : Math.floor(value)),
                          ),
                        )
                      },
                    }}
                  />
                }
              />
              {consumable && (
                <StockNumberRow
                  label={
                    <>
                      {t('pantry.quickUpdate.unpackedLabel')}{' '}
                      <span className="text-xs font-normal">
                        ({trackingUnit})
                      </span>
                    </>
                  }
                  control={
                    <QuantityStepper
                      value={unpacked}
                      onStep={setUnpacked}
                      step={step}
                      round={(n) => roundToStep(n, step)}
                      max={maxUnpacked}
                      disabled={locked}
                      decreaseLabel={t('pantry.quickUpdate.decreaseUnpacked')}
                      increaseLabel={t('pantry.quickUpdate.increaseUnpacked')}
                      inputProps={{
                        step,
                        'aria-label': t('pantry.quickUpdate.unpackedField', {
                          unit: trackingUnit,
                        }),
                        value: unpacked,
                        max: maxUnpacked,
                        readOnly: locked,
                        onChange: (e) => {
                          const parsed = Number.parseFloat(e.target.value)
                          setUnpacked(Number.isNaN(parsed) ? 0 : parsed)
                        },
                        onBlur: (e) => {
                          const parsed = Number.parseFloat(e.target.value)
                          setUnpacked(
                            Math.min(
                              maxUnpacked,
                              Math.max(0, Number.isNaN(parsed) ? 0 : parsed),
                            ),
                          )
                        },
                      }}
                    />
                  }
                />
              )}
            </StockNumberGrid>
            <Button
              type="button"
              variant="neutral-outline"
              size="sm"
              disabled={
                locked || (packed === maxPacked && unpacked === maxUnpacked)
              }
              onClick={() => {
                setPacked(maxPacked)
                setUnpacked(maxUnpacked)
              }}
            >
              {t('items.moveStock.all')}
            </Button>

            {/* The date the target gets (design 2.3) */}
            {target && preview.kind === 'ask' && (
              <section className="space-y-2">
                <p id="moveStockDateAsk" className="text-sm">
                  {t('items.moveStock.dateAsk', {
                    location: target.name,
                    item: name,
                  })}
                </p>
                <RadioGroup
                  aria-labelledby="moveStockDateAsk"
                  value={choice}
                  onValueChange={(value) => setChoice(value as MoveDateChoice)}
                >
                  {(
                    [
                      ['EARLIEST', 'items.moveStock.dateEarliest'],
                      ['TARGET', 'items.moveStock.dateTarget'],
                      ['MOVED', 'items.moveStock.dateMoved'],
                    ] as const
                  ).map(([value, key]) => (
                    <div key={value} className="flex items-center gap-2">
                      <RadioGroupItem
                        value={value}
                        id={`moveStockDate-${value}`}
                      />
                      <Label
                        htmlFor={`moveStockDate-${value}`}
                        className="cursor-pointer font-normal normal-case"
                      >
                        {t(key, {
                          date: dateText(preview.expiries[value]),
                          location: target.name,
                        })}
                      </Label>
                    </div>
                  ))}
                </RadioGroup>
              </section>
            )}
            {target && preview.kind === 'result' && preview.expiry && (
              <p className="text-sm">
                {t('items.moveStock.dateResult', {
                  location: target.name,
                  date: dateText(preview.expiry),
                })}
              </p>
            )}

            {/* A place that never held the item: its target and refill */}
            {target && isNew && (
              <section className="space-y-2">
                <p className="text-sm">
                  {t('items.moveStock.newRow', {
                    item: name,
                    location: target.name,
                  })}
                </p>
                <StockNumberGrid>
                  <StockNumberRow
                    label={t('pantry.quickUpdate.targetLabel')}
                    control={
                      <QuantityStepper
                        value={newTarget}
                        onStep={setNewTarget}
                        step={
                          !consumable || item.targetUnit === 'package'
                            ? 1
                            : step
                        }
                        disabled={locked}
                        decreaseLabel={t('pantry.quickUpdate.decreaseTarget')}
                        increaseLabel={t('pantry.quickUpdate.increaseTarget')}
                        inputProps={{
                          'aria-label': t('pantry.quickUpdate.targetField', {
                            unit: trackingUnit,
                          }),
                          value: newTarget,
                          readOnly: locked,
                          onChange: (e) => {
                            const parsed = Number.parseFloat(e.target.value)
                            setNewTarget(
                              Number.isNaN(parsed) ? 0 : Math.max(0, parsed),
                            )
                          },
                        }}
                      />
                    }
                  />
                  <StockNumberRow
                    label={t('pantry.quickUpdate.refillLabel')}
                    control={
                      <QuantityStepper
                        value={newRefill}
                        onStep={setNewRefill}
                        step={consumable ? step : 1}
                        disabled={locked}
                        decreaseLabel={t('pantry.quickUpdate.decreaseRefill')}
                        increaseLabel={t('pantry.quickUpdate.increaseRefill')}
                        inputProps={{
                          'aria-label': t('pantry.quickUpdate.refillField', {
                            unit: trackingUnit,
                          }),
                          value: newRefill,
                          readOnly: locked,
                          onChange: (e) => {
                            const parsed = Number.parseFloat(e.target.value)
                            setNewRefill(
                              Number.isNaN(parsed) ? 0 : Math.max(0, parsed),
                            )
                          },
                        }}
                      />
                    }
                  />
                </StockNumberGrid>
              </section>
            )}

            {/* The item is not active at the target (design 2.4) */}
            {target && isInactive && (
              <section className="space-y-2">
                <p className="text-sm">
                  {t('items.moveStock.inactive', {
                    item: name,
                    location: target.name,
                  })}
                </p>
                <div className="flex items-start gap-2">
                  <Checkbox
                    id="moveStockMakeActive"
                    checked={makeActive}
                    onCheckedChange={(checked) =>
                      setMakeActive(checked === true)
                    }
                    aria-describedby="moveStockInactiveHint"
                  />
                  <div className="space-y-1">
                    <Label
                      htmlFor="moveStockMakeActive"
                      className="cursor-pointer font-normal normal-case"
                    >
                      {t('items.moveStock.makeActive', {
                        item: name,
                        location: target.name,
                      })}
                    </Label>
                    <p
                      id="moveStockInactiveHint"
                      className="text-xs text-foreground-muted"
                    >
                      {t('items.moveStock.inactiveHint', {
                        location: target.name,
                      })}
                    </p>
                  </div>
                </div>
              </section>
            )}

            {error && (
              <p role="alert" className="text-sm text-status-error-foreground">
                {error === 'changed'
                  ? t('items.moveStock.changed', { item: name })
                  : t('items.moveStock.failed')}
              </p>
            )}
          </DialogMain>
          <DialogFooter>
            <Button
              type="button"
              variant="neutral-outline"
              onClick={onClose}
              disabled={locked}
            >
              {t('common.cancel')}
            </Button>
            <Button
              ref={moveButtonRef}
              type="button"
              onClick={handleMove}
              disabled={!canMove}
              isLoading={locked}
            >
              {t('items.moveStock.move')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </FormLockProvider>
  )
}
