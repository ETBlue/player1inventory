import { createFileRoute } from '@tanstack/react-router'
import { ChevronDown } from 'lucide-react'
import { useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { CautionLine } from '@/components/reference/CautionLine'
import { DerivedEffectList } from '@/components/reference/DerivedEffectList'
import { ItemNutrientRow } from '@/components/reference/ItemNutrientRow'
import { NutrientSuggestionRow } from '@/components/reference/NutrientSuggestionRow'
import { FormLockProvider, useFormLock } from '@/components/shared/FormLock'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { ReadOnlyNote } from '@/components/shared/ReadOnlyNote'
import { SearchInput } from '@/components/shared/SearchInput'
import { SectionHeading } from '@/components/shared/SectionHeading'
import { useSuggestionCombobox } from '@/components/shared/SuggestionList'
import { TopBarSaveButton } from '@/components/shared/TopBarSaveButton'
import { Button } from '@/components/ui/button'
import { useItem } from '@/hooks'
import { useDisplayName } from '@/hooks/useDisplayName'
import {
  useEffects,
  useItemNutrients,
  useNutrients,
  useSetItemNutrients,
} from '@/hooks/useNutrients'
import { usePermissions } from '@/hooks/usePermissions'
import { useRelationTabSave } from '@/hooks/useRelationTabSave'
import { templateItemOf } from '@/lib/addFromTemplate'
import { derivedEffectLines } from '@/lib/itemEffects'
import {
  allNutrientSuggestionsOf,
  type NutrientSuggestion,
  openNutrientSuggestions,
  rowOfDecision,
  type SuggestionDecision,
  writeInputOf,
} from '@/lib/nutrientSuggestions'
import type { ItemNutrientView, NutrientView } from '@/lib/referenceView'
import { showSaveError } from '@/lib/saveError'
import { useTemplate } from '@/lib/templateLoader'
import { cn } from '@/lib/utils'
import { namesInclude } from '@/types'

export const Route = createFileRoute('/items/$id/nutrients')({
  component: NutrientsTab,
})

/** A decided suggestion as a stored-row view, for the draft. */
function viewOfDecision(
  suggestion: NutrientSuggestion,
  decision: SuggestionDecision,
): ItemNutrientView {
  const row = rowOfDecision(suggestion, decision)
  return {
    nutrientRef: row.nutrientRef,
    level: row.level ?? 'contains',
    amount: suggestion.amount,
    unit: suggestion.unit,
    basis: suggestion.basis,
    links: [{ url: suggestion.source }],
  }
}

function sameRows(
  a: readonly ItemNutrientView[],
  b: readonly ItemNutrientView[],
): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

/**
 * The item Nutrients tab (catalog templates design 10.10; plan PR N3b, task
 * N3.2): the template's suggestions with Accept and Decline, the item's
 * nutrients, the declined suggestions with Restore (folded), the derived
 * effects and the caution line. Every press changes the draft only; the top
 * bar Save writes the whole list in one `setItemNutrients` call, declined
 * rows included (like the Tags tab, `items/CLAUDE.md`).
 */
function NutrientsTab() {
  const { t } = useTranslation()
  const displayName = useDisplayName()
  const { id } = Route.useParams()
  const { data: item } = useItem(id)
  const nutrients = useNutrients()
  const effects = useEffects()
  const stored = useItemNutrients(id)
  const { setItemNutrients, isPending } = useSetItemNutrients()
  const { canEditCatalog, roleKnown } = usePermissions()
  const template = useTemplate()
  const lock = useFormLock()
  const saving = lock.locked || isPending

  const [draft, setDraft] = useState<ItemNutrientView[] | null>(null)
  const saved = stored.data ?? []
  const shown = draft ?? saved
  const dirty = draft !== null && !sameRows(draft, saved)
  const [declinedOpen, setDeclinedOpen] = useState(false)
  const declinedId = useId()
  const [query, setQuery] = useState('')

  const allNutrients = nutrients.data ?? []
  const byRef = useMemo(
    () => new Map(allNutrients.map((n) => [n.ref, n])),
    [allNutrients],
  )
  const effectNames = useMemo(
    () => new Map((effects.data ?? []).map((e) => [e.ref, e])),
    [effects.data],
  )
  const nameOf = (ref: string) => {
    const row = byRef.get(ref) ?? effectNames.get(ref)
    return row ? displayName(row) : ref
  }

  const suggestions = useMemo(() => {
    if (!item || !template) return []
    return allNutrientSuggestionsOf(
      templateItemOf(item, template.templateItems),
      allNutrients,
    )
  }, [item, template, allNutrients])
  const open = openNutrientSuggestions(suggestions, shown)
  const accepted = shown.filter((row) => row.level !== 'declined')
  const declined = shown.filter((row) => row.level === 'declined')
  const lines = derivedEffectLines(accepted, allNutrients)

  const edit = (next: ItemNutrientView[]) => {
    if (!canEditCatalog || saving) return
    setDraft(next)
  }
  const decide = (
    suggestion: NutrientSuggestion,
    decision: SuggestionDecision,
  ) =>
    edit([
      ...shown.filter((row) => row.nutrientRef !== suggestion.nutrientRef),
      viewOfDecision(suggestion, decision),
    ])
  const removeRow = (ref: string) =>
    edit(shown.filter((row) => row.nutrientRef !== ref))
  const setLevel = (ref: string, level: 'contains' | 'high') =>
    edit(
      shown.map((row) => (row.nutrientRef === ref ? { ...row, level } : row)),
    )

  const addable = useMemo(() => {
    const text = query.trim()
    if (text === '') return []
    const taken = new Set(shown.map((row) => row.nutrientRef))
    return allNutrients.filter(
      (n) => !n.retired && !taken.has(n.ref) && namesInclude(n.names, text),
    )
  }, [query, shown, allNutrients])
  const addNutrient = (nutrient: NutrientView) => {
    edit([
      ...shown,
      {
        nutrientRef: nutrient.ref,
        level: 'contains',
        amount: null,
        unit: null,
        basis: null,
        links: [],
      },
    ])
    setQuery('')
  }
  const combobox = useSuggestionCombobox({
    rows: addable,
    enabled: canEditCatalog,
    label: t('itemNutrients.addList'),
    rowKey: (row) => row.ref,
    renderRow: (row) => <span className="capitalize">{displayName(row)}</span>,
    onPick: addNutrient,
    alwaysOpen: true,
  })

  const write = async (): Promise<boolean> => {
    const sent = shown
    try {
      await setItemNutrients(id, sent.map(writeInputOf))
    } catch (err) {
      showSaveError(err, { catalog: true })
      return false
    }
    setDraft(null)
    toast.success(t('items.detail.saved'))
    return true
  }
  const save = async (): Promise<boolean> => (await lock.run(write)) ?? false
  const { canSave, saveSlot } = useRelationTabSave({
    dirty,
    isPending: saving,
    canEdit: canEditCatalog,
    save,
  })

  if (!item) return null
  if (nutrients.isLoading || stored.isLoading) return <LoadingSpinner />

  return (
    <FormLockProvider lock={lock}>
      <div className="p-4 space-y-4 max-w-2xl mx-auto">
        <TopBarSaveButton
          saveSlot={saveSlot}
          onClick={save}
          disabled={!canSave}
          isLoading={saving}
        />
        {roleKnown && !canEditCatalog && (
          <ReadOnlyNote text={t('settings.catalogReadOnly')} />
        )}
        <CautionLine />

        {open.length > 0 && (
          <section
            aria-labelledby="item-nutrient-suggestions"
            className="space-y-3"
          >
            <SectionHeading id="item-nutrient-suggestions" lineAbove={false}>
              {t('itemNutrients.suggestionsHeading')}
            </SectionHeading>
            <p className="text-sm text-foreground-muted">
              {t('itemNutrients.suggestionsHint')}
            </p>
            <ul className="space-y-3">
              {open.map((suggestion) => {
                const nutrient = byRef.get(suggestion.nutrientRef)
                if (!nutrient) return null
                return (
                  <NutrientSuggestionRow
                    key={suggestion.nutrientRef}
                    suggestion={suggestion}
                    nutrient={nutrient}
                    disabled={saving}
                    {...(canEditCatalog
                      ? {
                          onAccept: () => decide(suggestion, 'accept'),
                          onDecline: () => decide(suggestion, 'decline'),
                        }
                      : {})}
                  />
                )
              })}
            </ul>
          </section>
        )}

        <section aria-labelledby="item-nutrients" className="space-y-3">
          <SectionHeading id="item-nutrients" lineAbove={open.length > 0}>
            {t('itemNutrients.nutrientsHeading')}
          </SectionHeading>
          {accepted.length === 0 ? (
            <p className="text-sm text-foreground-muted">
              {t('itemNutrients.empty')}
            </p>
          ) : (
            <ul className="space-y-3">
              {accepted.map((row) => (
                <ItemNutrientRow
                  key={row.nutrientRef}
                  row={row}
                  nutrient={byRef.get(row.nutrientRef)}
                  disabled={saving}
                  {...(canEditCatalog
                    ? {
                        onLevelChange: (level: 'contains' | 'high') =>
                          setLevel(row.nutrientRef, level),
                        onRemove: () => removeRow(row.nutrientRef),
                      }
                    : {})}
                />
              ))}
            </ul>
          )}
          {canEditCatalog && (
            <div className="rounded-md border border-accessory">
              <div className="px-2">
                <SearchInput
                  label={t('itemNutrients.addLabel')}
                  value={query}
                  onValueChange={setQuery}
                  className="h-9 px-1 outline-none"
                  inputProps={{
                    ...combobox.inputProps,
                    placeholder: t('itemNutrients.addPlaceholder'),
                  }}
                />
              </div>
              {combobox.suggestions}
            </div>
          )}
        </section>

        {declined.length > 0 && (
          <section className="space-y-2">
            <Button
              type="button"
              variant="neutral-link"
              size="sm"
              className="px-0"
              aria-expanded={declinedOpen}
              aria-controls={declinedId}
              onClick={() => setDeclinedOpen((was) => !was)}
            >
              <ChevronDown
                aria-hidden="true"
                className={cn(
                  'size-4 transition-transform',
                  !declinedOpen && '-rotate-90',
                )}
              />
              {t('itemNutrients.declinedCount', { count: declined.length })}
            </Button>
            <ul id={declinedId} hidden={!declinedOpen} className="space-y-3">
              {declined.map((row) => (
                <ItemNutrientRow
                  key={row.nutrientRef}
                  row={row}
                  nutrient={byRef.get(row.nutrientRef)}
                  disabled={saving}
                  {...(canEditCatalog
                    ? { onRestore: () => removeRow(row.nutrientRef) }
                    : {})}
                />
              ))}
            </ul>
          </section>
        )}

        <section aria-labelledby="item-effects" className="space-y-3">
          <SectionHeading id="item-effects">
            {t('itemNutrients.effectsHeading')}
          </SectionHeading>
          <p className="text-sm text-foreground-muted">
            {t('itemNutrients.effectsHint')}
          </p>
          <DerivedEffectList lines={lines} nameOf={nameOf} />
        </section>
      </div>
    </FormLockProvider>
  )
}
