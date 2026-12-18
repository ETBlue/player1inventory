import { ArrowDown, ArrowUp } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Badge } from '@/components/ui/badge'
import type { EffectDirection, EvidenceLevel, ReferenceOrigin } from '@/types'

// The marks of a nutrient, an effect or a link (catalog templates design
// 10.2.4, 10.9 and 10.12). Each badge holds its word, never only a colour
// or an arrow. Colours come from the badge variants (design tokens).

const ORIGIN_VARIANT = {
  builtIn: 'neutral-outline',
  household: 'secondary-outline',
  own: 'primary-outline',
} as const

/** "Built in", "Household version" or "Own"; and "The built-in value changed" when it did. */
export function OriginBadges({
  origin,
  builtInChanged = false,
}: {
  origin: ReferenceOrigin
  builtInChanged?: boolean
}) {
  const { t } = useTranslation()
  return (
    <>
      <Badge variant={ORIGIN_VARIANT[origin]} className="normal-case">
        {t(`nutrients.origin.${origin}`)}
      </Badge>
      {builtInChanged && (
        <Badge variant="warning-inverse" className="normal-case">
          {t('nutrients.builtInChanged')}
        </Badge>
      )}
    </>
  )
}

const EVIDENCE_VARIANT = {
  authorised: 'ok-inverse',
  review: 'primary-outline',
  mixed: 'neutral-outline',
  household: 'secondary-outline',
} as const

export function EvidenceBadge({ evidence }: { evidence: EvidenceLevel }) {
  const { t } = useTranslation()
  return (
    <Badge variant={EVIDENCE_VARIANT[evidence]} className="normal-case">
      {t(`effects.evidence.${evidence}`)}
    </Badge>
  )
}

/** The arrow AND the word: "↓ lowers" or "↑ raises". */
export function DirectionMark({ direction }: { direction: EffectDirection }) {
  const { t } = useTranslation()
  const Icon = direction === 'lowers' ? ArrowDown : ArrowUp
  return (
    <span className="inline-flex items-center gap-1 text-sm">
      <Icon aria-hidden="true" className="h-4 w-4" />
      {t(`effects.direction.${direction}`)}
    </span>
  )
}
