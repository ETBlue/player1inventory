import { Link } from '@tanstack/react-router'
import {
  Activity,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Pencil,
  X,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  type EffectAxisPick,
  type EffectChoice,
  MIN_EVIDENCE_CHOICES,
  type MinEvidenceChoice,
  samePick,
} from '@/lib/effectFilter'

interface EffectFilterDropdownProps {
  /** Each effect and direction a link reaches (`effectChoicesOf`). */
  choices: readonly EffectChoice[]
  selected: readonly EffectAxisPick[]
  /** `undefined`: every level (the default, owner answer Q21). */
  minEvidence: MinEvidenceChoice | undefined
  onToggle: (pick: EffectAxisPick) => void
  onEvidenceChange: (level: MinEvidenceChoice | undefined) => void
  onClear: () => void
  showManageLink?: boolean
}

const EVIDENCE_LABEL = {
  all: 'itemFilters.effects.evidenceAll',
  review: 'itemFilters.effects.evidenceReview',
  authorised: 'itemFilters.effects.evidenceAuthorised',
} as const

/**
 * The Effects axis of the item filters (catalog templates design 10.11 and
 * 10.11.3; design guide `patterns/nutrients-and-effects.mdx`, *The effect
 * filter*). Each choice is an effect and a direction, with the arrow AND the
 * word for a screen reader. Under them, how strict the evidence must be, for
 * every pick and both directions.
 */
export function EffectFilterDropdown({
  choices,
  selected,
  minEvidence,
  onToggle,
  onEvidenceChange,
  onClear,
  showManageLink = true,
}: EffectFilterDropdownProps) {
  const { t } = useTranslation()
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          variant={selected.length > 0 ? 'neutral' : 'neutral-ghost'}
          size="xs"
          className="gap-1"
        >
          <Activity />
          {t('itemFilters.effects.label')}
          {selected.length > 0 && (
            <span className="text-xs font-semibold">{selected.length}</span>
          )}
          <ChevronDown />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="max-h-[70vh] overflow-y-auto"
      >
        {choices.map((choice) => {
          const Arrow = choice.direction === 'lowers' ? ArrowDown : ArrowUp
          return (
            <DropdownMenuCheckboxItem
              key={`${choice.effectRef}:${choice.direction}`}
              checked={selected.some((p) => samePick(p, choice))}
              onCheckedChange={() =>
                onToggle({
                  effectRef: choice.effectRef,
                  direction: choice.direction,
                })
              }
              onSelect={(e) => e.preventDefault()}
              aria-label={t('itemFilters.effects.choice', {
                effect: choice.name,
                direction: t(`effects.direction.${choice.direction}`),
              })}
            >
              <span className="capitalize">{choice.name}</span>
              <Arrow aria-hidden="true" className="h-4 w-4" />
            </DropdownMenuCheckboxItem>
          )
        })}
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-xs text-foreground-muted">
          {t('itemFilters.effects.evidenceHeading')}
        </DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={minEvidence ?? 'all'}
          onValueChange={(value) =>
            onEvidenceChange(
              value === 'all' ? undefined : (value as MinEvidenceChoice),
            )
          }
        >
          {(['all', ...MIN_EVIDENCE_CHOICES] as const).map((level) => (
            <DropdownMenuRadioItem
              key={level}
              value={level}
              onSelect={(e) => e.preventDefault()}
            >
              {t(EVIDENCE_LABEL[level])}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        {selected.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={onClear}>
              <X className="h-4 w-4" />
              <span className="text-xs">{t('common.clear')}</span>
            </DropdownMenuItem>
          </>
        )}
        {showManageLink && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link
                to="/settings/household/effects"
                className="flex items-center gap-1.5"
              >
                <Pencil className="h-4 w-4" />
                <span>{t('itemFilters.effects.manage')}</span>
              </Link>
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
