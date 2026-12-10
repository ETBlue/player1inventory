import { Globe } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { useLanguage } from '@/hooks/useLanguage'
import type { LanguagePreference } from '@/lib/language'
import { cn } from '@/lib/utils'

interface LanguageCardProps {
  /**
   * Fit the 224px desktop sidebar: drop the `ml-9` indent and use the small
   * button size with less side padding, like `ThemeCard`.
   */
  compact?: boolean
}

/**
 * The language choices, in button order. Each language is named in its own
 * language ("English", "正體中文"), so a person who cannot read the app's
 * language can still find theirs.
 *
 * **A choice between 2 or 3 common options is a group of buttons** (owner
 * request 2026-12-10; design guide, *Patterns › Forms*, *A choice of 2 or 3
 * options*). It was a select until then. **A third language goes in a "More
 * languages" dropdown after these buttons**, not as a fourth button: EN and
 * TW stay buttons because they are the common ones.
 */
const CHOICES: { value: LanguagePreference; labelKey: string }[] = [
  { value: 'auto', labelKey: 'settings.language.autoShort' },
  { value: 'en', labelKey: 'settings.language.nativeNames.en' },
  { value: 'tw', labelKey: 'settings.language.nativeNames.tw' },
]

export function LanguageCard({ compact = false }: LanguageCardProps) {
  const { preference, language, setPreference } = useLanguage()
  const { t } = useTranslation()
  const size = compact ? 'sm' : 'default'

  return (
    <Card className="space-y-2 px-4">
      <CardHeader className="flex items-center gap-4">
        <Globe className="h-5 w-5 text-foreground-muted shrink-0" />
        <div>
          <CardTitle>{t('settings.language.label')}</CardTitle>
          <CardDescription>
            {preference === 'auto'
              ? t('settings.language.autoDetected', {
                  language: t(`settings.language.languages.${language}`),
                })
              : t('settings.language.description')}
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent
        role="group"
        aria-label={t('settings.language.label')}
        className={cn('flex items-center', !compact && 'ml-9')}
      >
        {CHOICES.map(({ value, labelKey }, index) => {
          const first = index === 0
          const last = index === CHOICES.length - 1
          return (
            <Button
              key={value}
              type="button"
              aria-pressed={preference === value}
              variant={preference === value ? 'neutral' : 'neutral-outline'}
              onClick={() => setPreference(value)}
              size={size}
              className={cn(
                'flex-1',
                first && 'rounded-tr-none rounded-br-none',
                last && 'rounded-tl-none rounded-bl-none',
                !first && !last && 'rounded-none -ml-px -mr-px',
                compact && 'px-2',
              )}
            >
              {t(labelKey)}
            </Button>
          )
        })}
      </CardContent>
    </Card>
  )
}
