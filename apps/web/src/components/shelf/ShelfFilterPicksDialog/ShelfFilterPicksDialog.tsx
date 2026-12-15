import { Check } from 'lucide-react'
import { useEffect, useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ItemSettingsChangeLines,
  ItemSettingsChangeTables,
} from '@/components/item/ItemSettingsChangeSummary'
import { FormLockProvider, useFormLock } from '@/components/shared/FormLock'
import { Button } from '@/components/ui/button'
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
  CONVERSION_LOCK_NOTE_KEY,
  type ConversionEdits,
  conversionEditState,
  editsFromPlan,
  type ItemSettingsPlan,
  type LocationRolesStatus,
  reseedEdits,
} from '@/lib/itemSettingsChange'
import {
  defaultPicksFor,
  type FilterAxis,
  type FilterPicks,
} from '@/lib/shelfUtils'

export interface ShelfFilterPicksDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Name of the item being added — used in the title only. */
  itemName: string
  /** Name of the filter shelf being joined — used in the title only. */
  shelfName: string
  /**
   * From `deriveFilterAxes`. Axes carrying `metBy` render read-only.
   *
   * The dialog resets its picks whenever this array's CONTENT changes (an axis's
   * `key`, `metBy`, or `options` set), not whenever the array reference changes — a
   * caller that recomputes `axes` inline every render (e.g. `axesFor(item)` invoked
   * directly in JSX) does not wipe the user's in-progress picks just by producing a
   * fresh array of equal content on an unrelated re-render.
   */
  axes: FilterAxis[]
  /**
   * Rejects to surface an inline error and keep the dialog open.
   *
   * `edits` holds the Target and Refill the person typed in the location
   * table of a "Mark as not consumable" change, by location id (shelf
   * consumable decision C29). `{}` when there is no table. The caller turns
   * them into the stock rows to send with `conversionsWithEdits`.
   */
  onConfirm: (picks: FilterPicks, edits: ConversionEdits) => Promise<void>
  /**
   * What "Mark as not consumable" also changes (shelf consumable decisions
   * C12, C24, C28), built by the caller with `planItemSettingsChange`:
   * - a plan: the recipe line, the stock line and the location table;
   * - `null` (or not given): the reads are still loading. "Loading data…"
   *   shows and Add is off;
   * - `'failed'`: a read failed with nothing cached. The read error shows
   *   and Add is off.
   * Read only while the Consumable row offers "Mark as not consumable".
   */
  consumablePlan?: ItemSettingsPlan | null | 'failed' | undefined
  /** The unit named by the stock line ("Now counting whole {unit}."). */
  switchedToUnit?: string
  /**
   * Whether the person may write a location's stock
   * (`usePermissions().canEditLocation`). A location of the plan they may
   * not write is a read-only row, and Add is off (C33). Default: every
   * location (local mode).
   */
  canEditLocation?: (locationId: string) => boolean
  /** Whether the location roles are known yet (`locationRolesStatus`). */
  locationRoles?: LocationRolesStatus
}

const EVERY_LOCATION = () => true

export function ShelfFilterPicksDialog({
  open,
  onOpenChange,
  itemName,
  shelfName,
  axes,
  onConfirm,
  consumablePlan,
  switchedToUnit = '',
  canEditLocation = EVERY_LOCATION,
  locationRoles = 'ready',
}: ShelfFilterPicksDialogProps) {
  const { t } = useTranslation()
  const idPrefix = useId()

  // Local picks: one entry per axis key (only unmet axes ever get a value).
  const [picks, setPicks] = useState<Record<string, string | undefined>>({})
  // The form lock: from the press of Add until the save settles, the picks,
  // the location table, Cancel, the close button and Escape are locked
  // (design guide, *Patterns › Forms*, *While a save runs*)
  const lock = useFormLock()
  const [error, setError] = useState<string | undefined>(undefined)
  // The Target and Refill typed in the location table. `null` until the plan
  // is first built; then the suggested values (`editsFromPlan`).
  const [edits, setEdits] = useState<ConversionEdits | null>(null)
  // The suggested values the fields were last seeded with. When the plan's
  // suggestions change (fresher stock arrived), a field the person has not
  // changed follows them; a changed field keeps its text (`reseedEdits`).
  const [seededFrom, setSeededFrom] = useState<ConversionEdits | null>(null)

  // Content-derived key for the reset effect below: `axes` is a fresh array on
  // every render for any caller that computes it inline in JSX (this is exactly
  // how ShelfDetailView calls it), so keying the effect on `axes` itself would
  // reset the user's in-progress picks on any unrelated re-render while the
  // dialog is open. Each axis contributes its `key` (identity), `metBy` (whether
  // it's read-only), and its options' ids and depths in order. `defaultPicksFor`
  // reads `depth` (it picks the one depth-0 option), so a tag moved in the tree
  // with the same ids in the same order must reset the picks too. That is every
  // field `defaultPicksFor` reads to decide what to seed, so two axis lists that
  // produce the same signature are interchangeable for this dialog's purposes
  // even when they're different array instances.
  const axisSignature = useMemo(
    () =>
      axes
        .map(
          (axis) =>
            `${axis.key}:${axis.metBy ?? ''}:${axis.options.map((o) => `${o.id}@${o.depth}`).join(',')}`,
        )
        .join('|'),
    [axes],
  )

  // Reset whenever the dialog opens or the axes' content changes, so reopening
  // on a different row does not carry the previous row's picks. `axes` itself is
  // deliberately excluded from the dependency list — see the `axisSignature`
  // comment above — in favor of the content-derived `axisSignature`, so this
  // must track CONTENT change, not reference change.
  // biome-ignore lint/correctness/useExhaustiveDependencies: axisSignature is the intentional content-based proxy for axes; re-running on every new axes reference is exactly the bug being fixed
  useEffect(() => {
    if (!open) return
    const defaults = defaultPicksFor(axes)
    const seeded: Record<string, string | undefined> = {}
    for (const axis of axes) {
      if (axis.metBy !== undefined) continue
      if (axis.kind === 'tag') {
        const tagId = defaults.tagIds.find((id) =>
          axis.options.some((o) => o.id === id),
        )
        if (tagId) seeded[axis.key] = tagId
      } else if (axis.kind === 'vendor') {
        if (defaults.vendorId) seeded[axis.key] = defaults.vendorId
      } else if (axis.kind === 'recipe') {
        if (defaults.recipeId) seeded[axis.key] = defaults.recipeId
      } else if (axis.kind === 'consumable') {
        // One option, picked, and it cannot be turned off (C13). Without
        // this seed Add would stay off for good.
        if (defaults.consumable !== undefined) {
          seeded[axis.key] = defaults.consumable
            ? 'consumable'
            : 'notConsumable'
        }
      }
    }
    setPicks(seeded)
    setEdits(null)
    setSeededFrom(null)
    setError(undefined)
  }, [open, axisSignature])

  const openAxes = axes.filter((axis) => axis.metBy === undefined)

  // "Mark as not consumable" also converts the item's stock and removes it
  // from its recipes. The summary shows under the row, and Add waits for it.
  const consumableAxis = openAxes.find((axis) => axis.kind === 'consumable')
  const marksNotConsumable =
    !!consumableAxis && picks[consumableAxis.key] === 'notConsumable'
  const plan =
    marksNotConsumable && consumablePlan && consumablePlan !== 'failed'
      ? consumablePlan
      : null

  // The suggested values. The caller builds the plan again on every render,
  // so the effect keys on the suggestions' content, not on the plan object.
  // A stale cached stock read can give a first plan that a fresh read then
  // replaces: the untouched fields move to the new suggestions (B.6 review).
  const suggested = plan ? editsFromPlan(plan) : null
  const suggestedKey = suggested ? JSON.stringify(suggested) : ''
  // biome-ignore lint/correctness/useExhaustiveDependencies: suggestedKey is the content of `suggested`; `edits` and `seededFrom` are read, and setting them must not run this again
  useEffect(() => {
    if (!suggested) return
    if (edits === null || seededFrom === null) {
      setEdits(suggested)
      setSeededFrom(suggested)
      return
    }
    if (JSON.stringify(seededFrom) === suggestedKey) return
    setEdits(reseedEdits(edits, seededFrom, suggested))
    setSeededFrom(suggested)
  }, [suggestedKey, edits === null])
  const shownEdits = edits ?? suggested ?? {}

  const editState = plan
    ? conversionEditState(plan, shownEdits, canEditLocation, {
        locationRoles,
      })
    : null
  // Add is off while the plan is not there (loading, or a read failed), and
  // while a field is not a whole number or a row is locked (C28, C29, C33).
  const consumableBlocked =
    marksNotConsumable && (plan === null || editState?.blocked === true)

  const canConfirm =
    openAxes.every((axis) => !!picks[axis.key]) && !consumableBlocked

  const handleClose = () => {
    onOpenChange(false)
  }

  // A second press while the lock runs is refused. The body catches a
  // refusal itself, so `run` never rejects.
  const handleConfirm = () => lock.run(confirm)

  const confirm = async () => {
    if (!canConfirm) return
    setError(undefined)

    const filterPicks: FilterPicks = {
      tagIds: axes
        .filter((axis) => axis.kind === 'tag' && axis.metBy === undefined)
        .map((axis) => picks[axis.key])
        .filter((id): id is string => !!id),
    }
    const vendorAxis = axes.find(
      (axis) => axis.kind === 'vendor' && axis.metBy === undefined,
    )
    if (vendorAxis) {
      const vendorId = picks[vendorAxis.key]
      if (vendorId) filterPicks.vendorId = vendorId
    }
    const recipeAxis = axes.find(
      (axis) => axis.kind === 'recipe' && axis.metBy === undefined,
    )
    if (recipeAxis) {
      const recipeId = picks[recipeAxis.key]
      if (recipeId) filterPicks.recipeId = recipeId
    }
    if (consumableAxis) {
      const value = picks[consumableAxis.key]
      if (value) filterPicks.consumable = value === 'consumable'
    }

    try {
      await onConfirm(filterPicks, marksNotConsumable ? shownEdits : {})
      onOpenChange(false)
    } catch {
      setError(t('items.searchTail.filterPicks.error'))
    }
  }

  return (
    <FormLockProvider lock={lock}>
      <Dialog open={open} onOpenChange={(v) => !v && handleClose()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {t('items.searchTail.filterPicks.title', {
                name: itemName,
                shelf: shelfName,
              })}
            </DialogTitle>
          </DialogHeader>
          <DialogMain className="space-y-4">
            {axes.map((axis) => {
              const labelId = `${idPrefix}-${axis.key}-label`
              const axisLabel =
                axis.kind === 'tag'
                  ? axis.typeName
                  : axis.kind === 'vendor'
                    ? t('items.searchTail.filterPicks.vendorAxis')
                    : axis.kind === 'consumable'
                      ? t('items.searchTail.filterPicks.consumableAxis')
                      : t('items.searchTail.filterPicks.recipeAxis')

              // Hoisted above the metBy early return so the met line below gets
              // the same name-casing treatment as the open-axis options: tags
              // and recipes render title-case per the project's Name Display
              // Convention, vendors render as-stored. The Consumable texts are
              // sentences, so they keep their own casing too.
              const nameClassName =
                axis.kind === 'tag' || axis.kind === 'recipe'
                  ? 'capitalize'
                  : 'normal-case'

              // A Consumable option has no name of its own (`''`): its text is
              // translated here. The met line names the value, the radio the
              // action.
              const metName = (option: FilterAxis['options'][number]) =>
                axis.kind === 'consumable'
                  ? t(
                      option.id === 'consumable'
                        ? 'itemFilters.consumable.consumable'
                        : 'itemFilters.consumable.notConsumable',
                    )
                  : option.name
              const optionName = (option: FilterAxis['options'][number]) =>
                axis.kind === 'consumable'
                  ? t(
                      option.id === 'consumable'
                        ? 'items.searchTail.filterPicks.markConsumable'
                        : 'items.searchTail.filterPicks.markNotConsumable',
                    )
                  : option.name

              if (axis.metBy !== undefined) {
                const metOption = axis.options.find((o) => o.id === axis.metBy)
                return (
                  <div key={axis.key} className="space-y-2">
                    <Label id={labelId}>{axisLabel}</Label>
                    <p
                      className={`flex items-center gap-1.5 text-sm text-foreground-muted ${nameClassName}`}
                    >
                      {/* Decorative — the visible text already carries the
                        "already satisfied" meaning via "Already set:". */}
                      <Check aria-hidden="true" className="size-3.5 shrink-0" />
                      {t('items.searchTail.filterPicks.met', {
                        name: metOption ? metName(metOption) : '',
                      })}
                    </p>
                  </div>
                )
              }

              // The summary under "Mark as not consumable", named by its radio.
              const summaryId = `${idPrefix}-${axis.key}-summary`
              const showSummary =
                axis.kind === 'consumable' && marksNotConsumable
              // A plan with no recipe and no stock row to convert has nothing
              // to say: no `<p>`, and the radio names nothing (B.6 review)
              const summaryIsEmpty =
                !!plan &&
                plan.removedFromRecipes === 0 &&
                plan.conversions.length === 0
              const describesSummary = showSummary && !summaryIsEmpty

              return (
                <div key={axis.key} className="space-y-2">
                  <Label id={labelId}>{axisLabel}</Label>
                  <RadioGroup
                    aria-labelledby={labelId}
                    value={picks[axis.key] ?? ''}
                    onValueChange={(value) =>
                      setPicks((prev) => ({ ...prev, [axis.key]: value }))
                    }
                  >
                    {axis.options.map((option) => {
                      const optionId = `${idPrefix}-${axis.key}-${option.id}`
                      return (
                        // A child tag is indented under the tag the rule names,
                        // 24px per level: the radio (16px) plus the gap (8px), so
                        // a child's radio sits under its parent's name.
                        <div
                          key={option.id}
                          className="flex items-center gap-2"
                          style={
                            option.depth > 0
                              ? { marginLeft: option.depth * 24 }
                              : undefined
                          }
                        >
                          <RadioGroupItem
                            value={option.id}
                            id={optionId}
                            {...(describesSummary
                              ? { 'aria-describedby': summaryId }
                              : {})}
                          />
                          <Label
                            htmlFor={optionId}
                            className={`font-normal cursor-pointer ${nameClassName}`}
                          >
                            {optionName(option)}
                          </Label>
                        </div>
                      )
                    })}
                  </RadioGroup>
                  {showSummary &&
                    (plan ? (
                      summaryIsEmpty ? null : (
                        <>
                          {/* Spans in a <p>: the markup
                          `ItemSettingsChangeLines` was written for (it sits
                          inside an AlertDialogDescription elsewhere). */}
                          <p
                            id={summaryId}
                            className="text-sm text-foreground-muted"
                          >
                            <ItemSettingsChangeLines
                              plan={plan}
                              fromConsumeAmount={0}
                              toConsumeAmount={0}
                              switchedToUnit={switchedToUnit}
                            />
                          </p>
                          <ItemSettingsChangeTables
                            plan={plan}
                            edits={shownEdits}
                            onEditsChange={setEdits}
                            errors={editState?.errors ?? {}}
                            lockedLocationIds={
                              editState?.lockedLocationIds ?? []
                            }
                            {...(editState?.lockedReason
                              ? {
                                  lockedNoteKey:
                                    CONVERSION_LOCK_NOTE_KEY[
                                      editState.lockedReason
                                    ],
                                }
                              : {})}
                          />
                        </>
                      )
                    ) : (
                      <p
                        id={summaryId}
                        className="text-sm text-foreground-muted"
                      >
                        {consumablePlan === 'failed'
                          ? t('items.detail.readsFailed')
                          : t('common.loadingData')}
                      </p>
                    ))}
                </div>
              )
            })}

            {error && (
              <p role="alert" className="text-sm text-status-error-foreground">
                {error}
              </p>
            )}
          </DialogMain>
          <DialogFooter>
            <Button variant="neutral-outline" onClick={handleClose}>
              {t('items.searchTail.filterPicks.cancel')}
            </Button>
            <Button
              onClick={handleConfirm}
              disabled={!canConfirm || lock.locked}
              isLoading={lock.locked}
            >
              {t('items.searchTail.filterPicks.confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </FormLockProvider>
  )
}
