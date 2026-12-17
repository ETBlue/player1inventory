import { FlaskConical } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'

interface TemplateAddNutrientsProps {
  /** The shown names of the household's items that can get nutrients. */
  itemNames: readonly string[]
  onAdd: () => void
  pending?: boolean
}

/**
 * "Add from template": the household's items that match a template item
 * with nutrients and have none yet, with ONE action, "Add nutrients", for
 * all of them (owner change 2026-12-17). Nothing is written before the
 * press. Hidden when no item is listed.
 */
export function TemplateAddNutrients({
  itemNames,
  onAdd,
  pending = false,
}: TemplateAddNutrientsProps) {
  const { t } = useTranslation()
  if (itemNames.length === 0) return null
  return (
    <section
      aria-labelledby="template-add-nutrients"
      className="mt-4 border-t border-accessory pt-4 space-y-2"
    >
      <h2 id="template-add-nutrients" className="font-medium">
        {t('addFromTemplate.nutrients.heading')}
      </h2>
      <p className="text-sm text-foreground-muted">
        {t('addFromTemplate.nutrients.hint', { count: itemNames.length })}
      </p>
      <ul className="text-sm list-disc pl-5 capitalize">
        {itemNames.map((name) => (
          <li key={name}>{name}</li>
        ))}
      </ul>
      <Button
        type="button"
        variant="neutral-outline"
        size="sm"
        disabled={pending}
        onClick={onAdd}
      >
        <FlaskConical aria-hidden="true" />
        {t('addFromTemplate.nutrients.add')}
      </Button>
    </section>
  )
}
