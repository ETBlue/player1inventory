import { useTranslation } from 'react-i18next'
import { LinkList } from '@/components/shared/LinkList'
import { useAppLanguage, useDisplayName } from '@/hooks/useDisplayName'
import { descriptionText, differingFields } from '@/lib/referencePages'
import type { EffectView, NutrientView } from '@/lib/referenceView'
import { cn } from '@/lib/utils'
import type { Link, ReferenceDescription, ReferenceNames } from '@/types'

interface Side {
  names: ReferenceNames
  description: ReferenceDescription
  links: Link[]
}

/**
 * Both values side by side (catalog templates design 10.2.3 and 10.2.4):
 * "Built-in now" and "Your household version", with the fields that
 * differ marked. Used on the Info tab of a household version and in the
 * "Restore the built-in value" confirm. Renders nothing for a row with no
 * household version.
 */
export function ReferenceCompare({
  row,
  className,
}: {
  row: NutrientView | EffectView
  className?: string
}) {
  const { t } = useTranslation()
  const language = useAppLanguage()
  if (row.builtIn === null) return null
  const differing = differingFields(row, language)
  const sides: Array<{ key: string; heading: string; side: Side }> = [
    {
      key: 'builtIn',
      heading: t('reference.builtInNow'),
      side: row.builtIn,
    },
    { key: 'household', heading: t('reference.yourVersion'), side: row },
  ]
  return (
    <div
      data-reference-compare
      className={cn('grid grid-cols-1 sm:grid-cols-2 gap-3', className)}
    >
      {sides.map(({ key, heading, side }) => (
        <section
          key={key}
          aria-label={heading}
          className="rounded-md border border-accessory p-3 space-y-2 text-sm"
        >
          <h3 className="font-medium">{heading}</h3>
          <CompareField
            label={t('reference.fields.names')}
            differs={differing.includes('names')}
          >
            <SideNames names={side.names} />
          </CompareField>
          <CompareField
            label={t('reference.fields.description')}
            differs={differing.includes('description')}
          >
            <p className="whitespace-pre-wrap">
              {descriptionText(side.description, language) || '–'}
            </p>
          </CompareField>
          <CompareField
            label={t('reference.fields.links')}
            differs={differing.includes('links')}
          >
            {side.links.length === 0 ? (
              <p>{t('reference.noSource')}</p>
            ) : (
              <LinkList
                links={side.links}
                name={heading}
                entity="item"
                builtInTitles
              />
            )}
          </CompareField>
        </section>
      ))}
    </div>
  )
}

function SideNames({ names }: { names: ReferenceNames }) {
  const displayName = useDisplayName()
  return (
    <p className="capitalize">
      {displayName({ names })}
      {names.en && names.tw && (
        <span className="text-foreground-muted">
          {' '}
          ({names.en} · {names.tw})
        </span>
      )}
    </p>
  )
}

function CompareField({
  label,
  differs,
  children,
}: {
  label: string
  differs: boolean
  children: React.ReactNode
}) {
  const { t } = useTranslation()
  return (
    <div>
      <p className="text-xs text-foreground-muted">
        {label}
        {differs && (
          <span className="text-status-warning-foreground">
            {' '}
            · {t('reference.differs')}
          </span>
        )}
      </p>
      {children}
    </div>
  )
}
