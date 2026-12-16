import type { TFunction } from 'i18next'
import { Check, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { limitParts } from '@/components/reference/NutrientFacts'
import { SourceList } from '@/components/reference/SourceList'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useAppLanguage, useDisplayName } from '@/hooks/useDisplayName'
import type {
  NutrientSuggestion,
  SuggestionDecision,
} from '@/lib/nutrientSuggestions'
import type { NutrientView } from '@/lib/referenceView'

/** "3.6 g per 100 g", or `null` when the row has no amount. */
export function amountText(
  row: {
    amount: number | null
    unit: string | null
    basis: string | null
  },
  t: TFunction,
): string | null {
  if (row.amount === null || row.unit === null || row.basis === null) {
    return null
  }
  return t(row.basis === '100mL' ? 'reference.per100mL' : 'reference.per100g', {
    value: row.amount,
    unit: row.unit,
  })
}

interface NutrientSuggestionRowProps {
  suggestion: NutrientSuggestion
  /** The household's view of the nutrient: its shown name and its limits. */
  nutrient: NutrientView
  /**
   * `true`: the two buttons are toggles with `aria-pressed`, and `decision`
   * is the choice so far ("Add from template" holds it until Add). Left out:
   * plain buttons that act at once (the item tab).
   */
  toggle?: boolean
  decision?: SuggestionDecision | undefined
  /** Left out (with `onDecline`): no buttons, for a person who cannot edit. */
  onAccept?: (() => void) | undefined
  onDecline?: (() => void) | undefined
  disabled?: boolean
}

/**
 * One nutrient suggestion from the template (catalog templates design
 * 10.3.5): the raw amount, both limits, the suggested level, the data
 * source, then Accept and Decline. The person sees all three numbers, so a
 * food just under a limit can still be accepted as "contains".
 */
export function NutrientSuggestionRow({
  suggestion,
  nutrient,
  toggle = false,
  decision,
  onAccept,
  onDecline,
  disabled = false,
}: NutrientSuggestionRowProps) {
  const { t } = useTranslation()
  const language = useAppLanguage()
  const displayName = useDisplayName()
  const name = displayName(nutrient)
  const amount = amountText(suggestion, t)
  const { contains, high } = nutrient.limits
  const toggles = toggle
  return (
    <li
      className="rounded-md border border-accessory p-3 space-y-1"
      data-nutrient-suggestion={suggestion.nutrientRef}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium capitalize">{name}</span>
        <Badge
          variant={suggestion.suggested ? 'primary-outline' : 'neutral-outline'}
          className="normal-case"
        >
          {t(`itemNutrients.suggested.${suggestion.suggested ?? 'none'}`)}
        </Badge>
      </div>
      <p className="text-sm">
        {amount ?? (suggestion.inCategory ? t('itemNutrients.inCategory') : '')}
      </p>
      <dl className="text-sm text-foreground-muted">
        {contains && (
          <div className="flex flex-wrap gap-x-1">
            <dt>{t('reference.limitContains')}:</dt>
            <dd>{limitParts(contains, t, language).join(' · ')}</dd>
          </div>
        )}
        {high && (
          <div className="flex flex-wrap gap-x-1">
            <dt>{t('reference.limitHigh')}:</dt>
            <dd>{limitParts(high, t, language).join(' · ')}</dd>
          </div>
        )}
      </dl>
      <SourceList links={[{ url: suggestion.source }]} name={name} />
      {(onAccept || onDecline) && (
        <div className="flex flex-wrap gap-2 pt-1">
          {onAccept && (
            <Button
              type="button"
              size="sm"
              // An unpressed toggle is a neutral outline, like Decline: the
              // primary outline text is under 4.5:1 on the page background
              // (axe, light mode, a11y.spec.ts)
              variant={
                !toggles || decision === 'accept'
                  ? 'primary'
                  : 'neutral-outline'
              }
              aria-label={t('itemNutrients.acceptName', { name })}
              {...(toggles ? { 'aria-pressed': decision === 'accept' } : {})}
              disabled={disabled}
              onClick={onAccept}
            >
              <Check aria-hidden="true" />
              {t('itemNutrients.accept')}
            </Button>
          )}
          {onDecline && (
            <Button
              type="button"
              size="sm"
              variant={decision === 'decline' ? 'neutral' : 'neutral-outline'}
              aria-label={t('itemNutrients.declineName', { name })}
              {...(toggles ? { 'aria-pressed': decision === 'decline' } : {})}
              disabled={disabled}
              onClick={onDecline}
            >
              <X aria-hidden="true" />
              {t('itemNutrients.decline')}
            </Button>
          )}
        </div>
      )}
    </li>
  )
}
