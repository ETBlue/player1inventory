import { Link, useNavigate } from '@tanstack/react-router'
import { ArrowLeft, Plus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { HouseholdPageTitle } from '@/components/household/HouseholdPageTitle'
import { CautionLine } from '@/components/reference/CautionLine'
import { EffectFilterAbout } from '@/components/reference/EffectFilterAbout'
import { OriginBadges } from '@/components/reference/ReferenceBadges'
import { AddNameDialog } from '@/components/shared/AddNameDialog'
import { DescriptionLine } from '@/components/shared/DescriptionLine'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { ReadOnlyNote } from '@/components/shared/ReadOnlyNote'
import { SearchInput } from '@/components/shared/SearchInput'
import { Toolbar } from '@/components/shared/Toolbar'
import { Button } from '@/components/ui/button'
import { useAppNavigation } from '@/hooks/useAppNavigation'
import { useAppLanguage, useDisplayName } from '@/hooks/useDisplayName'
import {
  useEffects,
  useNutrients,
  useOwnReferenceWrites,
} from '@/hooks/useNutrients'
import { usePermissions } from '@/hooks/usePermissions'
import { namesFromField } from '@/lib/nameField'
import {
  descriptionText,
  effectLinkCounts,
  nutrientTree,
  shownLinks,
} from '@/lib/referencePages'
import { showSaveError } from '@/lib/saveError'
import { namesInclude } from '@/types'

export type ReferencePageKind = 'nutrient' | 'effect'

interface ListRow {
  ref: string
  names: { en?: string; tw?: string }
  depth: number
  origin: 'builtIn' | 'household' | 'own'
  builtInChangedSince: boolean
  description: string
  meta: string
}

/**
 * Settings › Nutrients and Settings › Effects (catalog templates design
 * 10.9; plan PR N3, task N3.1). Nutrients show as a tree; each row has its
 * origin mark, "The built-in value changed" when it did, the description
 * line and a count. A search matches the names in both languages. "New
 * nutrient" / "New effect" make an own row; a household member sees the
 * list read only.
 */
export function ReferenceListPage({ kind }: { kind: ReferencePageKind }) {
  const { t } = useTranslation()
  const language = useAppLanguage()
  const displayName = useDisplayName()
  const navigate = useNavigate()
  const { goBack } = useAppNavigation('/settings')
  const nutrients = useNutrients()
  const effects = useEffects()
  const writes = useOwnReferenceWrites()
  const { canEditCatalog, roleKnown } = usePermissions()
  const [query, setQuery] = useState('')
  const [addOpen, setAddOpen] = useState(false)
  const [addName, setAddName] = useState('')
  const section = kind === 'nutrient' ? 'nutrients' : 'effects'
  const path =
    kind === 'nutrient'
      ? '/settings/household/nutrients'
      : '/settings/household/effects'

  const loading =
    nutrients.isLoading || (kind === 'effect' && effects.isLoading)
  const allNutrients = nutrients.data ?? []

  let rows: ListRow[]
  if (kind === 'nutrient') {
    rows = nutrientTree(allNutrients, query).map(({ nutrient, depth }) => ({
      ...nutrient,
      depth,
      description: descriptionText(nutrient.description, language),
      meta: t('settings.nutrients.effectCount', {
        count: shownLinks(nutrient.effects).length,
      }),
    }))
  } else {
    const counts = effectLinkCounts(allNutrients)
    rows = (effects.data ?? [])
      .filter((effect) => namesInclude(effect.names, query))
      .map((effect) => {
        const count = counts.get(effect.ref) ?? { lowers: 0, raises: 0 }
        return {
          ...effect,
          depth: 0,
          description: descriptionText(effect.description, language),
          meta: `${t('settings.effects.lowersCount', { count: count.lowers })} · ${t('settings.effects.raisesCount', { count: count.raises })}`,
        }
      })
  }

  const handleAdd = async () => {
    const names = namesFromField(addName, language)
    try {
      const ref =
        kind === 'nutrient'
          ? await writes.createNutrient({ names })
          : await writes.createEffect({ names })
      setAddOpen(false)
      setAddName('')
      await navigate({ to: `${path}/$ref`, params: { ref } })
    } catch (err) {
      showSaveError(err, { catalog: true })
    }
  }

  return (
    <div className="h-[100cqh] grid grid-rows-[auto_auto_1fr]">
      <Toolbar className="justify-between">
        <div className="flex items-center gap-2">
          <Button
            variant="neutral-ghost"
            size="icon"
            className="lg:hidden"
            aria-label={t('common.goBack')}
            onClick={goBack}
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <h1>
            <HouseholdPageTitle current={path} />
          </h1>
        </div>
        {canEditCatalog && (
          <Button
            size="icon"
            className="lg:w-auto lg:px-3"
            icon={<Plus />}
            aria-label={t(`settings.${section}.newButton`)}
            onClick={() => setAddOpen(true)}
          >
            <span className="hidden lg:inline">
              {t(`settings.${section}.newButton`)}
            </span>
          </Button>
        )}
      </Toolbar>
      <div className="px-4 py-2 border-b border-accessory">
        <SearchInput
          label={t(`settings.${section}.searchLabel`)}
          value={query}
          onValueChange={setQuery}
        />
      </div>
      <div className="overflow-y-auto [container-type:size] pb-4">
        {roleKnown && !canEditCatalog && <ReadOnlyNote />}
        {kind === 'effect' && (
          <>
            <CautionLine className="px-4 py-2" />
            <EffectFilterAbout className="mx-4 mb-2" />
          </>
        )}
        {loading ? (
          <LoadingSpinner />
        ) : rows.length === 0 ? (
          <p className="px-4 py-6 text-sm text-foreground-muted">
            {t(`settings.${section}.noMatch`)}
          </p>
        ) : (
          <ul aria-label={t(`settings.${section}.label`)}>
            {rows.map((row) => (
              <li key={row.ref} className="border-b border-accessory">
                <Link
                  to={`${path}/$ref`}
                  params={{ ref: row.ref }}
                  className="block py-3 pr-4 hover:bg-background-elevated"
                  // A child sits under its parent: 1.5rem per level
                  style={{ paddingLeft: `${1 + row.depth * 1.5}rem` }}
                >
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-medium capitalize">
                      {displayName(row)}
                    </span>
                    <OriginBadges
                      origin={row.origin}
                      builtInChanged={row.builtInChangedSince}
                    />
                  </span>
                  <DescriptionLine text={row.description} />
                  <span className="block text-xs text-foreground-muted">
                    {row.meta}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
      <AddNameDialog
        open={addOpen}
        title={t(`settings.${section}.newButton`)}
        submitLabel={t('common.add')}
        name={addName}
        inputClassName="capitalize"
        isPending={writes.isPending}
        onNameChange={setAddName}
        onAdd={handleAdd}
        onClose={() => {
          setAddOpen(false)
          setAddName('')
        }}
      />
    </div>
  )
}
