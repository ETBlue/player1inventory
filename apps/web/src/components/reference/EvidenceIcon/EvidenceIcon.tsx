import {
  BadgeCheck,
  BookOpenCheck,
  type LucideIcon,
  NotepadText,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'
import { EVIDENCE_LEVELS, type EvidenceLevel } from '@/types'

/**
 * The icon of each evidence level (owner review of PR #707, round 2): the
 * effect badge shows the level as an icon, not as text. "Mixed or weak" and
 * "added by the household" share `NotepadText`, so the accessible name is
 * the only difference between them. The legend (`EvidenceLegend`, on
 * Settings › Effects) says what each icon means. Design guide
 * `patterns/nutrients-and-effects.mdx`, *The effect filter*.
 */
export const EVIDENCE_ICON: Record<EvidenceLevel, LucideIcon> = {
  authorised: BadgeCheck,
  review: BookOpenCheck,
  mixed: NotepadText,
  household: NotepadText,
}

/**
 * The icon of a level. With `label` (the default) it has an accessible name
 * ("evidence: systematic review"); pass `label={false}` when the text around
 * it already names the level.
 */
export function EvidenceIcon({
  evidence,
  label = true,
  className,
}: {
  evidence: EvidenceLevel
  label?: boolean
  className?: string
}) {
  const { t } = useTranslation()
  const Icon = EVIDENCE_ICON[evidence]
  return (
    <>
      <Icon
        aria-hidden="true"
        data-evidence-icon={evidence}
        className={cn('h-3.5 w-3.5 shrink-0', className)}
      />
      {label && (
        <span className="sr-only">
          {t('effects.legend.iconLabel', {
            level: t(`effects.evidence.${evidence}`),
          })}
        </span>
      )}
    </>
  )
}

/** What each evidence icon means, strongest first. */
export function EvidenceLegend() {
  const { t } = useTranslation()
  return (
    <div data-evidence-legend>
      <p className="font-medium">{t('effects.legend.heading')}</p>
      <ul className="mt-1 space-y-1">
        {EVIDENCE_LEVELS.map((level) => (
          <li key={level} className="flex items-center gap-2">
            <EvidenceIcon evidence={level} label={false} className="h-4 w-4" />
            <span>{t(`effects.evidence.${level}`)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
