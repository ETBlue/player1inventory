import { ArrowLeft, ArrowRight } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ParentLocationField } from '@/components/location/ParentLocationField'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { CareGroup, EmergencyPack } from '@/data/template/types'
import { CARE_GROUPS } from '@/lib/emergencyPack'
import type { MoveTarget } from '@/lib/locationMove'
import { cn } from '@/lib/utils'

/** Where the pack puts its items (Q30; sub-locations design 6) */
export type PackWhere = 'new' | 'inside' | 'active'

/** What the pack settings give back on Next */
export interface PackForm {
  pack: EmergencyPack
  /**
   * A new location, a new sub-location inside `parentId` (sub-locations
   * plan W4.1), or the active location (home stockpile only, Q30)
   */
  where: PackWhere
  /** The parent of a new sub-location (`where: 'inside'`) */
  parentId: string | null
  locationName: string
  people: number
  days: number
  bottleLitres: number
  care: CareGroup[]
}

interface TemplatePackSettingsProps {
  /** The values the form opens with */
  initial: PackForm
  /**
   * The active location's name, when the person may stock there. Only the
   * home stockpile offers it; without it the pack always makes a location.
   */
  activeLocationName?: string | undefined
  /**
   * The parents a new sub-location may go inside, from `newLocationParents`
   * (`lib/locationMove.ts`), without "None (top location)". Given only when
   * the person may create a sub-location somewhere (cloud: an organizer of
   * a top location; local: always); without it there is no such choice.
   */
  parentTargets?: readonly MoveTarget[] | undefined
  /** The household's "Levels inside a location" (the `tooDeep` reason) */
  maxDepth?: number | undefined
  /**
   * The name of a visible location the typed name matches, if any; with a
   * parent, only a location inside that parent
   */
  existingLocationName?:
    | ((name: string, parentId?: string) => string | undefined)
    | undefined
  onBack: () => void
  onNext: (form: PackForm) => void
}

type Errors = Partial<
  Record<'locationName' | 'people' | 'days' | 'bottleLitres' | 'parent', string>
>

/**
 * Step 2 of an emergency pack (emergency supplies addendum 4.3; plan PR T4):
 * where the items go, the number of people, and for the home stockpile the
 * days and the water bottle size; then "Also for" (Q36, all off). The texts
 * name the location; they never say "here". "A new sub-location" (plan
 * W4.1) shows with `parentTargets` and adds the "Parent location" field,
 * the same field and disabled rows as the Add location dialog. The choices
 * are a group of buttons (design guide *Emergency Packs › Where the items
 * go*).
 */
export function TemplatePackSettings({
  initial,
  activeLocationName,
  parentTargets,
  maxDepth,
  existingLocationName,
  onBack,
  onNext,
}: TemplatePackSettingsProps) {
  const { t } = useTranslation()
  const id = useId()
  const home = initial.pack === 'home-stockpile'
  const canUseActive = home && activeLocationName !== undefined
  const canUseInside = parentTargets !== undefined && maxDepth !== undefined
  const allowed = (choice: PackWhere) =>
    choice === 'new' ||
    (choice === 'active' && canUseActive) ||
    (choice === 'inside' && canUseInside)
  const [where, setWhere] = useState<PackWhere>(
    allowed(initial.where) ? initial.where : 'new',
  )
  const [parentId, setParentId] = useState<string | null>(initial.parentId)
  const parentOk =
    parentId !== null &&
    (parentTargets ?? []).some(
      (target) => target.id === parentId && target.status === 'ok',
    )
  const [locationName, setLocationName] = useState(initial.locationName)
  const [people, setPeople] = useState(String(initial.people))
  const [days, setDays] = useState(String(initial.days))
  const [bottle, setBottle] = useState(String(initial.bottleLitres))
  const [care, setCare] = useState<CareGroup[]>(initial.care)
  const [errors, setErrors] = useState<Errors>({})

  const wholeNumber = (text: string) => {
    const value = Number(text)
    return text.trim() !== '' && Number.isInteger(value) && value >= 1
      ? value
      : undefined
  }

  const next = () => {
    const found: Errors = {}
    const peopleValue = wholeNumber(people)
    if (peopleValue === undefined) {
      found.people = t('addFromTemplate.pack.wholeNumber')
    }
    const daysValue = home ? wholeNumber(days) : initial.days
    if (daysValue === undefined) {
      found.days = t('addFromTemplate.pack.wholeNumber')
    }
    const bottleValue = home ? Number(bottle) : initial.bottleLitres
    if (home && !(bottle.trim() !== '' && bottleValue > 0)) {
      found.bottleLitres = t('addFromTemplate.pack.positiveNumber')
    }
    if (where !== 'active' && locationName.trim() === '') {
      found.locationName = t('addFromTemplate.pack.nameNeeded')
    }
    if (where === 'inside' && !parentOk) {
      found.parent = t('addFromTemplate.pack.parentNeeded')
    }
    setErrors(found)
    if (
      Object.keys(found).length > 0 ||
      peopleValue === undefined ||
      daysValue === undefined
    ) {
      return
    }
    onNext({
      pack: initial.pack,
      where,
      parentId: where === 'inside' ? parentId : null,
      locationName: locationName.trim(),
      people: peopleValue,
      days: daysValue,
      bottleLitres: bottleValue,
      care,
    })
  }

  const existing =
    where === 'new' && locationName.trim() !== ''
      ? existingLocationName?.(locationName)
      : where === 'inside' &&
          parentId !== null &&
          parentOk &&
          locationName.trim() !== ''
        ? existingLocationName?.(locationName, parentId)
        : undefined

  // The choices, in the order of design 6: new, inside, the active location
  const choices: { key: PackWhere; label: string; ownCasing?: boolean }[] = [
    { key: 'new', label: t('addFromTemplate.pack.whereNew') },
    ...(canUseInside
      ? [
          {
            key: 'inside' as const,
            label: t('addFromTemplate.pack.whereInside'),
          },
        ]
      : []),
    ...(canUseActive
      ? [
          {
            key: 'active' as const,
            label: activeLocationName ?? '',
            ownCasing: true,
          },
        ]
      : []),
  ]

  const field = (
    key: keyof Errors,
    label: string,
    value: string,
    onChange: (value: string) => void,
    inputMode: 'numeric' | 'decimal' | undefined,
    hint?: string,
  ) => {
    const fieldId = `${id}-${key}`
    const describedBy = [
      errors[key] ? `${fieldId}-error` : undefined,
      hint ? `${fieldId}-hint` : undefined,
    ]
      .filter(Boolean)
      .join(' ')
    return (
      <div className="space-y-1">
        <Label htmlFor={fieldId}>{label}</Label>
        <Input
          id={fieldId}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          {...(inputMode ? { inputMode } : {})}
          aria-invalid={errors[key] ? true : undefined}
          aria-describedby={describedBy || undefined}
          autoComplete="off"
        />
        {hint && (
          <p id={`${fieldId}-hint`} className="text-sm text-foreground-muted">
            {hint}
          </p>
        )}
        {errors[key] && (
          <p
            id={`${fieldId}-error`}
            className="text-sm text-importance-destructive-foreground"
          >
            {errors[key]}
          </p>
        )}
      </div>
    )
  }

  return (
    <form
      className="min-h-[100cqh] flex flex-col items-center p-6 gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        next()
      }}
      noValidate
    >
      <h2 className="text-xl">
        {t(`addFromTemplate.pack.names.${initial.pack}`)}
      </h2>
      <div className="w-full max-w-sm space-y-4">
        <p className="text-sm text-foreground-muted">
          {t(`addFromTemplate.pack.settingsIntro.${initial.pack}`)}
        </p>

        {choices.length > 1 && (
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium mb-2">
              {t('addFromTemplate.pack.where')}
            </legend>
            {/* Two or three options: a group of buttons (design guide, Forms
                › A choice of 2 or 3 options); the fieldset is the group */}
            <div className="flex items-stretch">
              {choices.map((choice, index) => (
                <Button
                  key={choice.key}
                  type="button"
                  aria-pressed={where === choice.key}
                  variant={where === choice.key ? 'neutral' : 'neutral-outline'}
                  onClick={() => setWhere(choice.key)}
                  className={cn(
                    // A long label wraps to a second line, so three
                    // choices fit a 390 px screen without cutting a word
                    'flex-1 min-w-0 h-auto min-h-9 py-1.5 whitespace-normal leading-tight',
                    index > 0 && '-ml-px rounded-tl-none rounded-bl-none',
                    index < choices.length - 1 &&
                      'rounded-tr-none rounded-br-none',
                    // A location name keeps its own casing (root CLAUDE.md)
                    choice.ownCasing && 'normal-case',
                  )}
                >
                  <span className="break-words">{choice.label}</span>
                </Button>
              ))}
            </div>
          </fieldset>
        )}

        {where === 'inside' && parentTargets && maxDepth !== undefined && (
          <ParentLocationField
            id={`${id}-parent`}
            targets={parentTargets}
            maxDepth={maxDepth}
            value={parentId}
            onChange={setParentId}
            {...(errors.parent ? { note: errors.parent } : {})}
          />
        )}

        {where !== 'active' &&
          field(
            'locationName',
            t('addFromTemplate.pack.locationName'),
            locationName,
            setLocationName,
            undefined,
            existing !== undefined
              ? t('addFromTemplate.pack.locationExists', { location: existing })
              : undefined,
          )}

        {field(
          'people',
          t('addFromTemplate.pack.people'),
          people,
          setPeople,
          'numeric',
        )}

        {home &&
          field(
            'days',
            t('addFromTemplate.pack.days'),
            days,
            setDays,
            'numeric',
            t('addFromTemplate.pack.daysHint'),
          )}

        {home &&
          field(
            'bottleLitres',
            t('addFromTemplate.pack.bottle'),
            bottle,
            setBottle,
            'decimal',
          )}

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium mb-2">
            {t('addFromTemplate.pack.alsoFor')}
          </legend>
          {CARE_GROUPS.map((group) => {
            const boxId = `${id}-care-${group}`
            return (
              <div key={group} className="flex items-center gap-2">
                <Checkbox
                  id={boxId}
                  checked={care.includes(group)}
                  onCheckedChange={(value) =>
                    setCare((now) =>
                      value === true
                        ? [...now.filter((g) => g !== group), group]
                        : now.filter((g) => g !== group),
                    )
                  }
                />
                <Label htmlFor={boxId}>
                  {t(`addFromTemplate.pack.care.${group}`)}
                </Label>
              </div>
            )
          })}
        </fieldset>
      </div>

      <div className="w-full max-w-sm flex gap-6">
        <Button
          type="button"
          variant="neutral-outline"
          className="flex-1"
          onClick={onBack}
        >
          <ArrowLeft />
          {t('onboarding.templateOverview.back')}
        </Button>
        <Button type="submit" variant="primary" className="flex-1">
          <ArrowRight />
          {t('addFromTemplate.pack.next')}
        </Button>
      </div>
    </form>
  )
}
