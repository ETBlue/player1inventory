import { ChevronDown, Ruler } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useAppLanguage, useUnitName } from '@/hooks/useDisplayName'
import { compareNames } from '@/lib/nameCollator'
import {
  filterItemsByTrackingUnit,
  type MeasurementUnitOption,
  measurementUnitOptions,
  type TrackingUnitFilter,
  type TrackingUnitFilterItem,
  trackingUnitParam,
} from '@/lib/trackingUnitFilter'
import { type LocalizedNames, NAME_LANGUAGES } from '@/types'

interface TrackingUnitFilterDropdownProps {
  value: TrackingUnitFilter
  onChange: (value: TrackingUnitFilter) => void
  /**
   * The items the list could show. The menu offers one choice per
   * measurement unit in use among them, each with a count.
   */
  items: TrackingUnitFilterItem[]
}

const ALL = 'all'

interface Choice {
  key: string
  label: string
  filter: TrackingUnitFilter
}

/**
 * The Unit filter of `ItemFilters` (design
 * docs/features/items/2026-12-06-tracking-unit-filter-design.md): All,
 * Packages, then a "Measurement" group with one choice per measurement unit
 * in use (g, ml…). One choice at a time, like the Consumable filter. Picking
 * one gives a list Bulk edit sees as one tracking unit.
 */
export function TrackingUnitFilterDropdown({
  value,
  onChange,
  items,
}: TrackingUnitFilterDropdownProps) {
  const { t } = useTranslation()
  const language = useAppLanguage()
  const { unit: unitName } = useUnitName()

  const options: MeasurementUnitOption[] = measurementUnitOptions(items)
  // The chosen unit stays in the menu when no item uses it any more (a
  // search hides them all), so the checked choice can still be seen.
  const chosenKey = trackingUnitParam(value) ?? ALL
  if (
    value.kind === 'measurement' &&
    !options.some((option) => option.key === chosenKey)
  ) {
    options.push({ unit: value.unit, names: value.unit, key: chosenKey })
  }

  const measurementChoices: Choice[] = labelled(options, (names) =>
    unitName(names),
  ).sort(
    (a, b) =>
      compareNames(a.label, b.label, language) || a.key.localeCompare(b.key),
  )

  const choicesByKey = new Map<string, Choice>()
  const allChoice: Choice = {
    key: ALL,
    label: t('itemFilters.unit.all'),
    filter: { kind: 'all' },
  }
  const packageChoice: Choice = {
    key: 'package',
    label: t('itemFilters.unit.packages'),
    filter: { kind: 'package' },
  }
  for (const choice of [allChoice, packageChoice, ...measurementChoices]) {
    choicesByKey.set(choice.key, choice)
  }

  const active = value.kind !== 'all'
  const activeLabel = choicesByKey.get(chosenKey)?.label ?? ''

  const renderChoice = (choice: Choice) => (
    <DropdownMenuRadioItem key={choice.key} value={choice.key}>
      <div className="flex items-center justify-between w-full">
        <span>{choice.label}</span>
        <span className="text-foreground-muted text-xs ml-2">
          ({filterItemsByTrackingUnit(items, choice.filter).length})
        </span>
      </div>
    </DropdownMenuRadioItem>
  )

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          variant={active ? 'neutral' : 'neutral-ghost'}
          size="xs"
          className="gap-1"
        >
          <Ruler />
          {/* With a choice made, the button says it ("Unit: g"), so the
              active filter can be read without opening the menu. */}
          {active
            ? t('itemFilters.unit.active', { unit: activeLabel })
            : t('itemFilters.unit.label')}
          <ChevronDown />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuRadioGroup
          value={chosenKey}
          onValueChange={(key) => {
            const choice = choicesByKey.get(key)
            if (choice) onChange(choice.filter)
          }}
        >
          {renderChoice(allChoice)}
          {renderChoice(packageChoice)}
          {measurementChoices.length > 0 && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-xs text-foreground-muted font-normal">
                {t('itemFilters.unit.measurement')}
              </DropdownMenuLabel>
              {measurementChoices.map(renderChoice)}
            </>
          )}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/**
 * One label per option: the unit in the app language. When two options
 * would show the same label (`{ en: 'g', tw: '克' }` and `{ tw: '克' }` in a
 * TW app), each adds its other names in brackets, so the two can be told
 * apart: "克 (g)" and "克".
 */
function labelled(
  options: MeasurementUnitOption[],
  shown: (names: LocalizedNames) => string,
): Choice[] {
  const labels = options.map((option) => shown(option.names))
  return options.map((option, index) => {
    const label = labels[index] ?? ''
    const clash = labels.some(
      (other, otherIndex) =>
        otherIndex !== index && other.toLowerCase() === label.toLowerCase(),
    )
    const others = NAME_LANGUAGES.map(
      (lang) => option.names[lang] ?? '',
    ).filter((name) => name !== '' && name !== label)
    return {
      key: option.key,
      label:
        clash && others.length > 0 ? `${label} (${others.join(', ')})` : label,
      filter: { kind: 'measurement', unit: option.unit },
    }
  })
}
