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

/** One place of the dialog: the source, or a location in the To list. */
export interface MovePlace {
  locationId: string
  /** The path, "House › Go bag": the To list and the From row. */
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
  /** The source. Its `stock` is required: a place with no row has nothing to move. */
  source: MovePlace & { stock: ItemStock }
  /** Every place the person may move to, the source left out. */
  targets: MovePlace[]
  /** The picked target, or `null` before a pick. */
  targetId: string | null
  onTargetChange: (locationId: string) => void
  isOpen: boolean
  onClose: () => void
  /** Rejects when the move is refused. The dialog stays open then. */
  onMove: (request: MoveStockRequest) => Promise<void>
}

function withStock(item: PantryItem, stock: ItemStock | undefined) {
  if (!stock) return null
  return joinItemStock(stripStockFields(item), stock, stock.locationId)
}

export function MoveStockDialog({
  item,
  source,
  targets,
  targetId,
  onTargetChange,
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

  // Fresh values each time the dialog opens, and when the target changes:
  // the date choice and the new-row fields belong to one target.
  const [wasOpen, setWasOpen] = useState(isOpen)
  const [seededTarget, setSeededTarget] = useState(targetId)
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen)
    if (isOpen) {
      setPacked(0)
      setUnpacked(0)
      setError(null)
    }
  }
  if (isOpen !== wasOpen || targetId !== seededTarget) {
    setSeededTarget(targetId)
    setChoice('EARLIEST')
    setNewTarget(0)
    setNewRefill(0)
    setMakeActive(false)
  }

  const name = displayName(item)
  const consumable = isConsumable(item)
  const target = targets.find((p) => p.locationId === targetId) ?? null

  // The units, as quick edit shows them
  const packedUnit = packageUnit(item) || defaultPackageUnit
  const measurementUnit = unit(rowUnitNames(item, 'measurementUnit'))
  const trackingUnit =
    consumable && item.targetUnit === 'measurement'
      ? measurementUnit || packedUnit
      : packedUnit
  const step = item.consumeAmount > 0 ? item.consumeAmount : 1
  const maxPacked = source.stock.packedQuantity
  // A move never opens a package; a non-consumable item has no opened stock
  const maxUnpacked = consumable ? source.stock.unpackedQuantity : 0
  const nothing = packed === 0 && unpacked === 0
  const tooMuch = packed > maxPacked || unpacked > maxUnpacked

  // The date part (design 2.3)
  const mode = inferExpirationMode({
    ...(item.expirationMode ? { expirationMode: item.expirationMode } : {}),
    ...(item.estimatedDueDays != null
      ? { estimatedDueDays: item.estimatedDueDays }
      : {}),
    ...(source.stock.dueDate ? { dueDate: source.stock.dueDate } : {}),
  })
  const targetHolds =
    !!target?.stock &&
    (target.stock.packedQuantity > 0 || target.stock.unpackedQuantity > 0)
  const datesKnown =
    mode !== 'days from purchase' ||
    (source.purchaseDate !== undefined &&
      (target?.stock === undefined || target.purchaseDate !== undefined))
  const preview =
    target && consumable && datesKnown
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
              ? (source.stock.dueDate ?? null)
              : (source.purchaseDate ?? null),
        })
      : { kind: 'none' as const }
  const dateText = (date: Date | null) =>
    date
      ? formatDate(date, language, { utc: mode === 'date' })
      : t('items.moveStock.noDate')

  const isNew = !!target && !target.stock
  const isInactive = !!target?.stock && !isStockActive(target.stock)
  const canMove = !!target && !nothing && !tooMuch && !locked

  async function handleMove() {
    if (!target || !canMove) return
    setError(null)
    await lock.run(async () => {
      try {
        await onMove({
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

  const sourceRow = withStock(item, source.stock)
  const targetRow = target ? withStock(item, target.stock) : null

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
            {/* From: the source and what it holds now */}
            <section className="space-y-1">
              <p className="text-sm font-medium">{t('items.moveStock.from')}</p>
              {sourceRow && (
                <div className="rounded-md border border-accessory-default px-3 py-2">
                  <ItemStockSummary
                    item={sourceRow}
                    nameAs="span"
                    // A location path: never `capitalize`
                    name={<span className="normal-case">{source.label}</span>}
                  />
                </div>
              )}
            </section>

            {/* To: every place the person may change, as paths */}
            <section className="space-y-1">
              <Label htmlFor="moveStockTo">{t('items.moveStock.to')}</Label>
              <Select
                value={targetId ?? ''}
                onValueChange={onTargetChange}
                disabled={locked}
              >
                <SelectTrigger id="moveStockTo" className="normal-case">
                  <SelectValue
                    placeholder={t('items.moveStock.toPlaceholder')}
                  />
                </SelectTrigger>
                <SelectContent>
                  {targets.map((place) => (
                    <SelectItem
                      key={place.locationId}
                      value={place.locationId}
                      className="normal-case"
                    >
                      {place.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {targetRow && (
                <div className="rounded-md border border-accessory-default px-3 py-2">
                  <ItemStockSummary
                    item={targetRow}
                    nameAs="span"
                    name={<span className="normal-case">{target?.label}</span>}
                  />
                </div>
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
