import { ArrowLeft, CheckCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { NutrientSuggestionRow } from '@/components/reference/NutrientSuggestionRow'
import { SectionHeading } from '@/components/shared/SectionHeading'
import { Toolbar } from '@/components/shared/Toolbar'
import { Button } from '@/components/ui/button'
import {
  decisionKey,
  type NutrientSuggestionGroup,
  type SuggestionDecision,
} from '@/lib/nutrientSuggestions'
import type { NutrientView } from '@/lib/referenceView'

interface TemplateNutrientStepProps {
  /** The picked template items the household does not have yet. */
  picked: readonly NutrientSuggestionGroup[]
  /** The household's items that match a template item, with open suggestions. */
  yours: readonly NutrientSuggestionGroup[]
  nutrientsByRef: ReadonlyMap<string, NutrientView>
  decisions: ReadonlyMap<string, SuggestionDecision>
  /** `undefined` takes the decision back (a second press of the same button). */
  onDecide: (key: string, decision: SuggestionDecision | undefined) => void
  /** "Accept all suggested": every shown row that has a suggested level. */
  onAcceptAll: () => void
  onBack: () => void
}

/**
 * The "Nutrients" step of "Add from template" (catalog templates design
 * 10.3.5; plan PR N3b, task N3.3): one row per item and nutrient, with the
 * raw amount, the limits, the suggested level, and Accept / Decline as
 * toggles. Nothing is accepted by default; the choices are written after
 * Add, in one call. "Nutrient suggestions for your items" lists the items
 * the household already has.
 */
export function TemplateNutrientStep({
  picked,
  yours,
  nutrientsByRef,
  decisions,
  onDecide,
  onAcceptAll,
  onBack,
}: TemplateNutrientStepProps) {
  const { t } = useTranslation()
  const empty = picked.length === 0 && yours.length === 0

  const renderGroups = (groups: readonly NutrientSuggestionGroup[]) =>
    groups.map((group) => (
      <section key={group.key} aria-label={group.label} className="space-y-2">
        <h4 className="font-medium capitalize">{group.label}</h4>
        <ul className="space-y-3">
          {group.suggestions.map((suggestion) => {
            const nutrient = nutrientsByRef.get(suggestion.nutrientRef)
            if (!nutrient) return null
            const key = decisionKey(group.key, suggestion.nutrientRef)
            const decision = decisions.get(key)
            return (
              <NutrientSuggestionRow
                key={key}
                suggestion={suggestion}
                nutrient={nutrient}
                toggle
                decision={decision}
                onAccept={() =>
                  onDecide(key, decision === 'accept' ? undefined : 'accept')
                }
                onDecline={() =>
                  onDecide(key, decision === 'decline' ? undefined : 'decline')
                }
              />
            )
          })}
        </ul>
      </section>
    ))

  return (
    <div className="min-h-[100cqh]">
      <Toolbar className="sticky top-0 z-10">
        <Button
          type="button"
          variant="neutral-ghost"
          size="icon"
          className="lg:w-auto lg:mr-3"
          aria-label={t('onboarding.templateOverview.back')}
          onClick={onBack}
        >
          <ArrowLeft className="h-4 w-4" />
          <span className="hidden lg:inline">
            {t('onboarding.templateOverview.back')}
          </span>
        </Button>
        <h2 className="min-w-0 truncate">
          {t('addFromTemplate.nutrients.title')}
        </h2>
        <span className="flex-1" />
        {!empty && (
          <Button
            type="button"
            variant="primary-ghost"
            size="sm"
            onClick={onAcceptAll}
          >
            <CheckCheck aria-hidden="true" />
            {t('addFromTemplate.nutrients.acceptAll')}
          </Button>
        )}
      </Toolbar>
      <div className="p-4 space-y-4 max-w-2xl mx-auto">
        <p className="text-sm text-foreground-muted">
          {empty
            ? t('addFromTemplate.nutrients.none')
            : t('addFromTemplate.nutrients.hint')}
        </p>
        {picked.length > 0 && (
          <div className="space-y-4">
            <SectionHeading lineAbove={false}>
              {t('addFromTemplate.nutrients.pickedHeading')}
            </SectionHeading>
            {renderGroups(picked)}
          </div>
        )}
        {yours.length > 0 && (
          <div className="space-y-4">
            <SectionHeading lineAbove={picked.length > 0}>
              {t('addFromTemplate.nutrients.yoursHeading')}
            </SectionHeading>
            {renderGroups(yours)}
          </div>
        )}
      </div>
    </div>
  )
}
