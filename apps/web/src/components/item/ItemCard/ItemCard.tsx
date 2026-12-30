import { isExpiringSoon } from '@p1i/types'
import { Link } from '@tanstack/react-router'
import {
  Calculator,
  ChefHat,
  Loader2,
  Minus,
  Plus,
  Store,
  TriangleAlert,
} from 'lucide-react'
import type React from 'react'
import { Fragment, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ItemStockSummary } from '@/components/item/ItemStockSummary'
import { ItemEffectBadges } from '@/components/reference/ItemEffectBadges'
import { DescriptionLine } from '@/components/shared/DescriptionLine'
import { Badge, type BadgeProps } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { useAppLanguage, useDisplayName } from '@/hooks/useDisplayName'
import type { ItemEffectEntry } from '@/hooks/useEffectFilter'
import { computeExpiryDate, inferExpirationMode } from '@/lib/expiration'
import { pressOnEnterOrSpace } from '@/lib/pressKeys'
import { getCurrentQuantity, isInactive } from '@/lib/quantityUtils'
import { sortTagsByTypeAndName } from '@/lib/tagSortUtils'
import { cardStockStatus, type TreePantryItem } from '@/lib/treeStock'
import { cn } from '@/lib/utils'
import type { Recipe, Tag, TagType, Vendor } from '@/types'
import { isConsumable } from '@/types'

interface ItemCardProps {
  // A pantry line on the total view (sub-locations plan PR W2) carries
  // `places` and `treeStatus`: the card names the places and shows the
  // worst status of them.
  item: TreePantryItem
  tags: Tag[]
  tagTypes: TagType[]
  // The active location's last purchase date for this item, or null/undefined
  // when there is none. REQUIRED, and not optional, on purpose: it feeds
  // `computeExpiryDate`, so a call site that forgot it would silently drop the
  // "Expires in N days" estimate with no compiler error.
  //
  // The card does NOT fetch this itself. Every container already calls
  // `useItemSortData(items)`, which reads every visible item's date in ONE
  // request; pass `purchaseDates?.get(item.id)` from there. A per-card query
  // meant one request per card, because `lastPurchaseDates` is keyed by
  // `['itemIds', 'locationId']` in `apollo/cloudCache.ts` and Apollo could not
  // merge one-item variable sets (issue #305).
  lastPurchaseDate: Date | null | undefined
  onTagClick?: (tagId: string) => void
  showTags?: boolean
  mode?:
    | 'pantry'
    | 'shopping'
    | 'tag-assignment'
    | 'recipe-assignment'
    | 'cooking'
  // Unified behavior props (mode-agnostic)
  isChecked?: boolean
  onCheckboxToggle?: () => void
  controlAmount?: number // shown in right-side controls (cart qty, recipe amount)
  minControlAmount?: number // minimum before minus disables (default: 1)
  onAmountChange?: (delta: number) => void
  // Shows ONE amount button instead of the `− n +` group: only the amount
  // (the unit is in its accessible name only). Pressing it calls this, and the caller opens a
  // dialog to set the amount in one request (the cart page, since
  // 2026-11-25; `CartAmountDialog`). A separate callback, not another
  // `mode`, so the cooking page and the recipe items tab keep `− n +` with
  // no change. When both are passed, this one wins.
  onAmountEdit?: () => void
  // The unit word of the amount, for example "pack" or "bottle". With
  // `onAmountEdit` (the cart) it is in the button's accessible name only.
  // With the `− n +` group (the recipe Items tab) it is shown after the
  // number, and the group is wider.
  amountUnit?: string
  onQuickUpdate?: () => void
  disabled?: boolean // disables checkbox and amount buttons (e.g. while saving)
  // The id of an element that says why the checkbox and amount buttons are
  // disabled. It goes on all three as `aria-describedby`. A location viewer's
  // cart and cooking pages pass their view-only note (households H5).
  controlsDescribedBy?: string | undefined
  isPending?: boolean // shows spinner on the last-clicked +/- button while a mutation is in flight
  vendors?: Vendor[]
  recipes?: Recipe[]
  onVendorClick?: (vendorId: string) => void
  onRecipeClick?: (recipeId: string) => void
  activeVendorIds?: string[]
  activeRecipeIds?: string[]
  activeTagIds?: string[]
  showExpiration?: boolean
  showTagSummary?: boolean
  // Suppresses every rendering derived from the ACTIVE LOCATION's stock:
  // the quantity text (which carries the unit), the progress bar, the severity card
  // tint and the inactive dimming. Surfaces that edit global item↔entity
  // relations (the four Settings assignment tabs) pass false so they never
  // show one location's state on a global page. The last two are styling
  // rather than content, and are exactly the ones a partial gate misses.
  showStock?: boolean
  highlightedName?: React.ReactNode
  // The item's description as a muted line under the name (notes plan PR 6,
  // design D7, owner Q5). Only the four Settings Items tabs pass it; Pantry,
  // Shopping and Cooking do not show descriptions (D9).
  showDescription?: boolean
  // Select mode of a pantry list (bulk edit items, design B5): the checkbox
  // is named "Select {name}", a tap on the card body toggles it, and the
  // card is not a link. The quick edit button does not show. Pass
  // `isChecked` and `onCheckboxToggle` with it.
  selectMode?: boolean
  // An active effect filter (catalog templates plan PR N5): how it matched
  // this item. Shows the effect badges (both directions when the item has
  // links in both). Pass `useEffectFilter().entryOf(item.id)`.
  effect?: ItemEffectEntry | undefined
}

export function ItemCard({
  item,
  tags,
  tagTypes,
  lastPurchaseDate,
  onTagClick: onTagClickProp,
  showTags = true,
  mode = 'pantry',
  isChecked,
  onCheckboxToggle,
  controlAmount,
  minControlAmount = 0,
  onAmountChange,
  onAmountEdit,
  amountUnit,
  onQuickUpdate,
  disabled,
  controlsDescribedBy,
  isPending = false,
  vendors = [],
  recipes = [],
  onVendorClick: onVendorClickProp,
  onRecipeClick: onRecipeClickProp,
  activeVendorIds,
  activeRecipeIds,
  activeTagIds,
  showExpiration = true,
  showTagSummary = true,
  showStock = true,
  highlightedName,
  showDescription = false,
  selectMode = false,
  effect,
}: ItemCardProps) {
  const { t } = useTranslation()
  const displayName = useDisplayName()
  const language = useAppLanguage()
  // In Select mode a badge is not a filter: a tap on it picks the card, like
  // a tap anywhere else on the card (bulk edit items, design B5).
  const onTagClick = selectMode ? undefined : onTagClickProp
  const onVendorClick = selectMode ? undefined : onVendorClickProp
  const onRecipeClick = selectMode ? undefined : onRecipeClickProp
  // The item's name in the app language (catalog names, D.3).
  const itemName = displayName(item)
  const estimatedDueDate = computeExpiryDate(
    item,
    lastPurchaseDate ?? undefined,
  )

  // A non-consumable item shows no expiry (design, PR 2).
  const consumable = isConsumable(item)
  // The card's colour follows the same numbers as its bar: whole pieces for a
  // non-consumable item (`getPieceCounts`, shared with `ItemStockSummary`).
  // A total view line shows the worst status of its places (design 4.4):
  // the sum of the places could hide one low place.
  const status = item.treeStatus ?? cardStockStatus(item)

  const isAmountControllable = [
    'shopping',
    'recipe-assignment',
    'cooking',
  ].includes(mode)

  if (
    import.meta.env.DEV &&
    isAmountControllable &&
    !onAmountChange &&
    !onAmountEdit
  ) {
    console.warn(
      'ItemCard: controlAmount requires onAmountChange or onAmountEdit to function.',
    )
  }

  // "Inactive" is the "Active here" switch — a per-location fact. When stock is
  // hidden the card must not read as inactive either, so this drives every
  // inactive-derived rendering rather than isInactive(item) directly.
  const showsInactive = showStock && isInactive(item)

  const [pendingDirection, setPendingDirection] = useState<-1 | 1 | null>(null)

  useEffect(() => {
    if (!isPending) setPendingDirection(null)
  }, [isPending])

  // Select mode: a disabled or pending card cannot be picked now
  const selectLocked = selectMode && (!!disabled || isPending)

  return (
    <Card
      variant={
        !showStock || isInactive(item) || status === 'ok' ? 'default' : status
      }
      // Select mode: a tap anywhere on the card toggles the pick (design B5).
      // The checkbox is the control for the keyboard and screen readers.
      // Not while the card is disabled or pending (main session review L4
      // of tasks B.7 and B.8).
      {...(selectMode && onCheckboxToggle && !selectLocked
        ? { onClick: () => onCheckboxToggle() }
        : {})}
      className={cn(
        onCheckboxToggle ? 'ml-10' : '',
        selectMode ? 'cursor-pointer' : '',
        // The right inset reserves room for the amount control, which sits
        // outside the card. The cart's one amount button (`onAmountEdit`) is
        // 3rem wide at `-right-14`, so it needs 4rem: 0.5rem on each side of it.
        // The `− n +` group (cooking, recipe items) is 6rem wide and keeps
        // its 7rem.
        // With a unit shown in the group (`amountUnit`), the group is 8rem
        // wide and needs 9rem.
        isAmountControllable
          ? onAmountEdit
            ? 'mr-16'
            : amountUnit
              ? 'mr-36'
              : 'mr-28'
          : '',
      )}
    >
      {/* Select mode shows no spinner: no list saves one card at a time
          there (main session review L5 of tasks B.7 and B.8). A pending card
          keeps its checkbox, turned off. */}
      {onCheckboxToggle &&
        (isPending && !selectMode ? (
          <Loader2
            className="h-4 w-4 animate-spin [transform-box:fill-box] absolute -ml-10"
            aria-label={
              isChecked
                ? t('common.removingName', { name: itemName })
                : t('common.addingName', { name: itemName })
            }
          />
        ) : (
          <Checkbox
            checked={!!isChecked}
            onCheckedChange={() => onCheckboxToggle()}
            // The card's own click toggles in Select mode; this click must
            // not reach it, or one tap toggles twice
            {...(selectMode ? { onClick: (e) => e.stopPropagation() } : {})}
            disabled={disabled || selectLocked}
            aria-describedby={controlsDescribedBy}
            aria-label={
              selectMode
                ? t('pantry.bulkEdit.selectItem', { name: itemName })
                : isChecked
                  ? t('common.removeName', { name: itemName })
                  : t('common.addName', { name: itemName })
            }
            className="absolute -ml-10"
          />
        ))}
      {isChecked && isAmountControllable && onAmountEdit && (
        <Button
          variant="neutral-outline"
          size="sm"
          className="absolute -right-14 top-1.5 w-12 justify-center px-1"
          onClick={(e) => {
            e.preventDefault()
            onAmountEdit()
          }}
          // The button shows only the number. The name keeps the unit, and the
          // visible number is inside the name (WCAG 2.5.3).
          aria-label={`Edit amount of ${itemName}: ${controlAmount ?? 0} ${amountUnit ?? ''}`.trimEnd()}
          aria-describedby={controlsDescribedBy}
          disabled={disabled || isPending}
        >
          <span className="truncate">{controlAmount ?? 0}</span>
        </Button>
      )}
      {isChecked && isAmountControllable && !onAmountEdit && (
        <div
          className={cn(
            'flex items-stretch absolute top-1.5',
            amountUnit ? '-right-34' : '-right-26',
          )}
        >
          <Button
            variant="neutral-outline"
            size="icon"
            className="rounded-tr-none rounded-br-none"
            onClick={(e) => {
              e.preventDefault()
              setPendingDirection(-1)
              onAmountChange?.(-1)
            }}
            aria-label={t('items.card.decreaseQuantity', { name: itemName })}
            aria-describedby={controlsDescribedBy}
            disabled={
              disabled || isPending || (controlAmount ?? 0) <= minControlAmount
            }
          >
            {isPending && pendingDirection === -1 ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Minus className="h-4 w-4" />
            )}
          </Button>
          <span
            className={cn(
              'flex items-center justify-center text-sm text-center border-b border-t border-accessory-emphasized',
              amountUnit ? 'w-16 gap-1 px-1 whitespace-nowrap' : 'w-[2rem]',
            )}
          >
            {controlAmount}
            {amountUnit && ' '}
            {amountUnit && (
              <span className="truncate text-xs text-foreground-muted">
                {amountUnit}
              </span>
            )}
          </span>
          <Button
            variant="neutral-outline"
            size="icon"
            className="rounded-tl-none rounded-bl-none"
            onClick={(e) => {
              e.preventDefault()
              setPendingDirection(1)
              onAmountChange?.(1)
            }}
            aria-label={t('items.card.increaseQuantity', { name: itemName })}
            aria-describedby={controlsDescribedBy}
            disabled={disabled || isPending}
          >
            {isPending && pendingDirection === 1 ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
          </Button>
          {/* Screen reader announcement for quantity changes */}
          <span className="sr-only" aria-live="polite" aria-atomic="true">
            {`${itemName}: ${controlAmount}${amountUnit ? ` ${amountUnit}` : ''}`}
          </span>
        </div>
      )}
      <CardHeader
        className={cn(
          'flex flex-row items-start justify-between gap-2',
          showsInactive ? 'opacity-muted' : '',
        )}
      >
        {selectMode ? (
          // Not a link in Select mode (B5): the whole card toggles the pick
          // (its `onClick` above), so this part is a plain block.
          <div className="flex-1 min-w-0">
            <ItemStockSummary
              item={item}
              showStock={showStock}
              name={highlightedName}
            />
          </div>
        ) : (
          <Link
            to="/items/$id"
            params={{ id: item.id }}
            className="flex-1 min-w-0"
          >
            <ItemStockSummary
              item={item}
              showStock={showStock}
              name={highlightedName}
            />
          </Link>
        )}
        {onQuickUpdate && mode === 'pantry' && !selectMode && (
          <Button
            variant="neutral-outline"
            size="icon"
            className="-mb-1"
            onClick={(e) => {
              e.preventDefault()
              onQuickUpdate()
            }}
            aria-label={t('items.card.updateQuantity', { name: itemName })}
            disabled={isPending}
            icon={
              isPending ? (
                <Loader2 className="h-4 w-4 animate-spin [transform-box:fill-box]" />
              ) : (
                <Calculator className="h-4 w-4" />
              )
            }
          ></Button>
        )}
      </CardHeader>
      {/* Outside the name link, so the link's name stays the item's */}
      {showDescription && <DescriptionLine text={item.description} />}
      {/* The places of a total view line: location names, as stored */}
      {showStock && item.places && (
        <DescriptionLine
          text={t('pantry.subLocations.inPlaces', {
            places: item.places.map((place) => place.label).join(', '),
          })}
        />
      )}
      <CardContent className={`mt-1 ${showsInactive ? 'opacity-muted' : ''}`}>
        {effect && <ItemEffectBadges entry={effect} />}
        <div className="flex items-center gap-1">
          {[
            // A non-consumable item shows no expiry (design, PR 2). Its
            // expiration settings are kept, only hidden.
            showExpiration &&
            consumable &&
            getCurrentQuantity(item) > 0 &&
            estimatedDueDate
              ? {
                  key: 'expiration',
                  node: (() => {
                    const daysUntilExpiration = Math.ceil(
                      (estimatedDueDate.getTime() - Date.now()) / 86400000,
                    )
                    // The shared rule (`@p1i/types`), so the server's
                    // location warnings count the same items.
                    const isWarning = isExpiringSoon(
                      estimatedDueDate,
                      item.expirationThreshold,
                      new Date(),
                    )

                    return (
                      <span
                        className={cn(
                          'inline-flex gap-1 text-xs',
                          isWarning
                            ? 'text-status-error-foreground'
                            : 'text-foreground',
                        )}
                      >
                        {isWarning && <TriangleAlert className="w-4 h-4" />}
                        {inferExpirationMode(item) === 'days from purchase'
                          ? // Relative mode: show "Expires in X days"
                            daysUntilExpiration >= 0
                            ? t('items.card.expiresIn', {
                                count: daysUntilExpiration,
                              })
                            : t('items.card.expiredAgo', {
                                count: Math.abs(daysUntilExpiration),
                              })
                          : // Explicit date mode: show "Expires on YYYY-MM-DD"
                            t('items.card.expiresOnDate', {
                              date: estimatedDueDate
                                .toISOString()
                                .split('T')[0],
                            })}
                      </span>
                    )
                  })(),
                }
              : null,

            !showTags && showTagSummary && tags.length > 0
              ? {
                  key: 'tags',
                  node: (
                    <span className="text-xs text-foreground-muted">
                      {t('items.card.tagCount', { count: tags.length })}
                    </span>
                  ),
                }
              : null,
            !showTags && showTagSummary && vendors.length > 0
              ? {
                  key: 'vendors',
                  node: (
                    <span className="text-xs text-foreground-muted">
                      {t('items.card.vendorCount', { count: vendors.length })}
                    </span>
                  ),
                }
              : null,
            !showTags && showTagSummary && recipes.length > 0
              ? {
                  key: 'recipes',
                  node: (
                    <span className="text-xs text-foreground-muted">
                      {t('items.card.recipeCount', { count: recipes.length })}
                    </span>
                  ),
                }
              : null,
          ]
            .filter(
              (entry): entry is NonNullable<typeof entry> => entry !== null,
            )
            .map((entry, index) => (
              <Fragment key={entry.key}>
                {index > 0 && (
                  <span className="text-xs text-foreground-muted">·</span>
                )}
                {entry.node}
              </Fragment>
            ))}
        </div>
        {tags.length > 0 && showTags && (
          <div className="flex flex-wrap gap-1 mt-1">
            {sortTagsByTypeAndName(tags, tagTypes, language).map((tag) => {
              const tagType = tagTypes.find((t) => t.id === tag.typeId)
              const bgColor = tagType?.color
              const tagVariant = bgColor
                ? activeTagIds?.includes(tag.id)
                  ? bgColor
                  : (`${bgColor}-inverse` as BadgeProps['variant'])
                : bgColor
              const isTagActive = activeTagIds?.includes(tag.id) ?? false
              return (
                <Badge
                  key={tag.id}
                  data-testid={`tag-badge-${displayName(tag)}`}
                  variant={tagVariant}
                  className={`text-xs ${onTagClick ? 'cursor-pointer' : ''}`}
                  {...(onTagClick
                    ? {
                        role: 'button',
                        tabIndex: 0,
                        'aria-pressed': isTagActive,
                        // A held key does not press again (`event.repeat`)
                        onKeyDown: pressOnEnterOrSpace(() =>
                          onTagClick(tag.id),
                        ),
                      }
                    : {})}
                  onClick={(e) => {
                    if (onTagClick) {
                      e.preventDefault()
                      e.stopPropagation()
                      onTagClick(tag.id)
                    }
                  }}
                >
                  {displayName(tag)}
                </Badge>
              )
            })}
          </div>
        )}
        {vendors.length > 0 && showTags && (
          <div className="flex flex-wrap gap-1 mt-1">
            {vendors.map((vendor) => {
              const isVendorActive =
                activeVendorIds?.includes(vendor.id) ?? false
              return (
                <Badge
                  key={vendor.id}
                  data-testid={`vendor-badge-${displayName(vendor)}`}
                  variant={isVendorActive ? 'neutral' : 'neutral-outline'}
                  className={`gap-1 text-xs normal-case ${onVendorClick ? 'cursor-pointer' : ''}`}
                  {...(onVendorClick
                    ? {
                        role: 'button',
                        tabIndex: 0,
                        'aria-pressed': isVendorActive,
                        // A held key does not press again (`event.repeat`)
                        onKeyDown: pressOnEnterOrSpace(() =>
                          onVendorClick(vendor.id),
                        ),
                      }
                    : {})}
                  onClick={(e) => {
                    if (onVendorClick) {
                      e.preventDefault()
                      e.stopPropagation()
                      onVendorClick(vendor.id)
                    }
                  }}
                >
                  <Store className="h-3 w-3" />
                  {displayName(vendor)}
                </Badge>
              )
            })}
          </div>
        )}
        {recipes.length > 0 && showTags && (
          <div className="flex flex-wrap gap-1 mt-1">
            {recipes.map((recipe) => {
              const isRecipeActive =
                activeRecipeIds?.includes(recipe.id) ?? false
              return (
                <Badge
                  key={recipe.id}
                  data-testid={`recipe-badge-${displayName(recipe)}`}
                  variant={isRecipeActive ? 'neutral' : 'neutral-outline'}
                  className={`gap-1 text-xs ${onRecipeClick ? 'cursor-pointer' : ''}`}
                  {...(onRecipeClick
                    ? {
                        role: 'button',
                        tabIndex: 0,
                        'aria-pressed': isRecipeActive,
                        // A held key does not press again (`event.repeat`)
                        onKeyDown: pressOnEnterOrSpace(() =>
                          onRecipeClick(recipe.id),
                        ),
                      }
                    : {})}
                  onClick={(e) => {
                    if (onRecipeClick) {
                      e.preventDefault()
                      e.stopPropagation()
                      onRecipeClick(recipe.id)
                    }
                  }}
                >
                  <ChefHat className="h-3 w-3" />
                  {displayName(recipe)}
                </Badge>
              )
            })}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
