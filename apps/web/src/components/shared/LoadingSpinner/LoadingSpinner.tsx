import { Loader2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

export function LoadingSpinner() {
  const { t } = useTranslation()
  return (
    // <output> has the implicit role "status", so a screen reader says the
    // hidden text "Loading" without moving focus. Biome's
    // useSemanticElements rule asks for <output> instead of a div with
    // role="status". The icon is only visual.
    <output className="flex min-h-[50cqh] items-center justify-center">
      <Loader2
        aria-hidden="true"
        className="size-8 animate-spin [transform-box:fill-box] text-foreground-muted"
      />
      <span className="sr-only">{t('common.loading')}</span>
    </output>
  )
}
