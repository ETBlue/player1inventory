import { ArrowLeft, Filter, Search, X } from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ItemFilters } from '@/components/item/ItemFilters'
import {
  CheckedOnlyEmpty,
  CheckedOnlyToggle,
} from '@/components/shared/CheckedOnlyToggle'
import { SearchInput } from '@/components/shared/SearchInput'
import { SelectAllCheckbox } from '@/components/shared/SelectAllCheckbox'
import { SubrowLine } from '@/components/shared/SubrowLine'
import { Toolbar } from '@/components/shared/Toolbar'
import { Button } from '@/components/ui/button'
import { templateTags, templateTagTypes } from '@/data/template/tags'
import type { TemplateItem, TemplateTag } from '@/data/template/types'
import { useCheckedOnlyView } from '@/hooks/useCheckedOnlyView'
import { convertDetectedLanguage } from '@/lib/language'
import { buildDepthFirstTagList } from '@/lib/tagUtils'
import { useTemplate } from '@/lib/templateLoader'
import {
  type Item,
  namesInclude,
  type Tag,
  type TagColor,
  type TagType,
} from '@/types'
import { TemplateItemRow } from './TemplateItemRow'

// ---------------------------------------------------------------------------
// Helpers — build mock tag/tagType data for ItemFilters and TemplateItemRow
// ---------------------------------------------------------------------------

function buildMockTag(templateTag: TemplateTag, resolvedName: string): Tag {
  return {
    id: templateTag.key,
    name: resolvedName,
    typeId: templateTag.typeKey,
    ...(templateTag.parentKey !== undefined
      ? { parentId: templateTag.parentKey }
      : {}),
  }
}

// No rows while the template loads (`lib/templateLoader.ts`)
const NO_ITEMS: readonly TemplateItem[] = []

function buildMockTagType(key: string, name: string, color: TagColor): TagType {
  return { id: key, name, color }
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface TemplateItemsBrowserProps {
  selectedKeys: Set<string>
  onSelectionChange: (keys: Set<string>) => void
  onBack: () => void
  /** Template items the household has already: shown, not pickable */
  addedKeys?: ReadonlySet<string>
  /**
   * Show only these template items (an emergency pack's rows, plan PR T4).
   * Absent: every template item.
   */
  onlyKeys?: ReadonlySet<string>
  /**
   * Template items the household has, that can still be picked: they show
   * "In the household" (a pack stocks them at its location)
   */
  householdKeys?: ReadonlySet<string>
}

const NO_KEYS: ReadonlySet<string> = new Set()

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function TemplateItemsBrowser({
  selectedKeys,
  onSelectionChange,
  onBack,
  addedKeys = NO_KEYS,
  onlyKeys,
  householdKeys = NO_KEYS,
}: TemplateItemsBrowserProps) {
  const { t, i18n } = useTranslation()
  // Read the language from i18next, the same source useOnboardingSetup uses.
  // Not useLanguage(): that hook reads localStorage once and calls
  // i18n.changeLanguage on mount, so the names would not follow a later
  // language change, and a list that only shows names would write the language.
  const language = convertDetectedLanguage(i18n.language ?? 'en')
  // The items load on demand; the list is empty for that moment
  const allItems = useTemplate()?.templateItems ?? NO_ITEMS
  const templateItems = useMemo(
    () =>
      onlyKeys ? allItems.filter((item) => onlyKeys.has(item.key)) : allItems,
    [allItems, onlyKeys],
  )

  // Unified filter state: tagTypeId → selected tag ids
  const [filterState, setFilterState] = useState<Record<string, string[]>>({})
  const [search, setSearch] = useState('')

  // Toggle visibility — all start closed
  const [filtersVisible, setFiltersVisible] = useState(false)
  const [searchVisible, setSearchVisible] = useState(false)

  // ---------------------------------------------------------------------------
  // Build resolved mock tag & tagType data (translated)
  // ---------------------------------------------------------------------------
  const mockTagTypes: TagType[] = useMemo(
    () =>
      templateTagTypes.map((tt) =>
        buildMockTagType(tt.key, tt.names[language], tt.color),
      ),
    [language],
  )

  const mockTagMap = useMemo(
    () =>
      new Map<string, Tag>(
        templateTags.map((tag) => [
          tag.key,
          buildMockTag(tag, tag.names[language]),
        ]),
      ),
    [language],
  )

  const mockTags: Tag[] = useMemo(
    () => templateTags.map((tag) => buildMockTag(tag, tag.names[language])),
    [language],
  )

  const mockTagsWithDepth = useMemo(
    () => buildDepthFirstTagList(mockTags, language),
    [mockTags, language],
  )

  // Minimal Item-shaped objects so ItemFilters can compute tag counts against
  // the template data set. Only `id` and `tagIds` are needed by calculateTagCount.
  const templateItemsAsItems = useMemo(
    (): Item[] =>
      templateItems.map((item) => ({
        id: item.key,
        name: item.key,
        tagIds: item.tagKeys,
        targetUnit: 'package' as const,
        targetQuantity: 0,
        refillThreshold: 0,
        packedQuantity: 0,
        unpackedQuantity: 0,
        consumeAmount: 1,
        createdAt: new Date(0),
        updatedAt: new Date(0),
      })),
    [templateItems],
  )

  // "Checked only" (design guide *Patterns › List Toolbars*, *Checked only*).
  // A pick has no saved state here, so a tick never moves a row.
  const checkedOnly = useCheckedOnlyView(
    useMemo(() => [...selectedKeys], [selectedKeys]),
    useCallback((key: string) => selectedKeys.has(key), [selectedKeys]),
  )

  // ---------------------------------------------------------------------------
  // Filtering
  // ---------------------------------------------------------------------------
  const matchedItems = useMemo(() => {
    const q = search.trim()

    return templateItems.filter((item) => {
      // Both languages, so "milk" finds 牛奶 in a TW onboarding.
      if (q && !namesInclude(item.names, q)) return false

      for (const [tagTypeId, selectedTagIds] of Object.entries(filterState)) {
        if (selectedTagIds.length === 0) continue

        const hasMatch = item.tagKeys.some((k) => {
          if (selectedTagIds.includes(k)) return true
          const tag = templateTags.find((tt) => tt.key === k)
          if (!tag || tag.typeKey !== tagTypeId) return false
          let parent = tag.parentKey
          while (parent !== undefined) {
            if (selectedTagIds.includes(parent)) return true
            const parentTag = templateTags.find((tt) => tt.key === parent)
            parent = parentTag?.parentKey
          }
          return false
        })
        if (!hasMatch) return false
      }

      return true
    })
  }, [templateItems, search, filterState])
  const visibleItems = matchedItems.filter((item) =>
    checkedOnly.shows(item.key),
  )

  // ---------------------------------------------------------------------------
  // Selection handlers
  // ---------------------------------------------------------------------------
  // The rows "Select all shown" changes: the shown rows that can be picked
  const shownKeys = visibleItems
    .filter((item) => !addedKeys.has(item.key))
    .map((item) => item.key)
  const pickedShown = shownKeys.filter((key) => selectedKeys.has(key)).length
  const selectAllChecked: boolean | 'indeterminate' =
    shownKeys.length > 0 && pickedShown === shownKeys.length
      ? true
      : pickedShown > 0
        ? 'indeterminate'
        : false
  const setShown = (on: boolean) => {
    const next = new Set(selectedKeys)
    for (const key of shownKeys) {
      if (on) next.add(key)
      else next.delete(key)
    }
    onSelectionChange(next)
  }

  const handleClearSelection = () => {
    onSelectionChange(new Set())
  }

  // "Clear filter" clears every filter, "Checked only" included
  const handleClearFilters = () => {
    setFilterState({})
    setSearch('')
    checkedOnly.off()
  }

  // "Checked only" hides rows, so it is a filter: it counts here, in the
  // "Showing" row and for "Select all shown" (design guide *Patterns › List
  // Toolbars*, *Checked only* and *The select-all checkbox*)
  const isFiltered =
    Object.values(filterState).some((ids) => ids.length > 0) ||
    !!search.trim() ||
    checkedOnly.on
  const showSelectAll = isFiltered

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------
  return (
    <div className="min-h-[100cqh]">
      {/* Row 1: Toolbar */}
      <Toolbar className="sticky top-0 z-10">
        <Button
          type="button"
          variant="neutral-ghost"
          size="icon"
          className="lg:w-auto lg:mr-3"
          // Below `lg` the text is hidden, so the icon button needs its own
          // name (2026-12-09)
          aria-label={t('onboarding.templateOverview.back')}
          onClick={onBack}
        >
          <ArrowLeft className="h-4 w-4" />
          <span className="hidden lg:inline">
            {t('onboarding.templateOverview.back')}
          </span>
        </Button>

        <span className="text-foreground-muted">
          {t('onboarding.itemsBrowser.selected', {
            count: selectedKeys.size,
          })}
        </span>

        <span className="flex-1" />

        {/* Clear drops the picks, like a top bar Cancel, so it has the
            same red ghost style (design guide › Button › Top bar Cancel) */}
        <Button
          type="button"
          variant="destructive-ghost"
          size="icon"
          className="lg:w-auto lg:px-3"
          icon={<X />}
          aria-label={t('onboarding.itemsBrowser.clearSelection')}
          onClick={handleClearSelection}
        >
          <span className="hidden lg:inline">
            {t('onboarding.itemsBrowser.clearSelection')}
          </span>
        </Button>
      </Toolbar>

      {/* Row 2 in groups (design guide *Patterns › List Toolbars*, *The groups
          of row 2*): the filter group: Filters, Checked only, then Search
          last */}
      <Toolbar className="bg-transparent border-none">
        <Button
          size="icon"
          variant={filtersVisible ? 'neutral' : 'neutral-ghost'}
          onClick={() => setFiltersVisible((v) => !v)}
          aria-label={t('common.filters')}
          aria-pressed={filtersVisible}
          className="lg:w-auto lg:px-3"
        >
          <Filter />
          <span className="hidden lg:inline">{t('common.filters')}</span>
        </Button>

        <CheckedOnlyToggle
          pressed={checkedOnly.on}
          onToggle={checkedOnly.toggle}
        />

        <Button
          size="icon"
          variant={searchVisible ? 'neutral' : 'neutral-ghost'}
          onClick={() => {
            if (searchVisible) setSearch('')
            setSearchVisible((v) => !v)
          }}
          aria-label={t('common.search')}
          aria-pressed={searchVisible}
          className="lg:w-auto lg:px-3"
        >
          <Search />
          <span className="hidden lg:inline">{t('common.search')}</span>
        </Button>

        <span className="flex-1" />
      </Toolbar>

      {/* Subrows under row 2, in the same order and with the same lines as
          ItemListToolbar (toolbar subrow lines design): the filter subrow
          (the filters, then the "Showing" status) first, then the search
          subrow. Each starts with ONE line above it and draws none under it;
          the header's own line follows the last one, so no two lines touch. */}
      {(filtersVisible || isFiltered) && <SubrowLine />}

      {/* Filters panel (conditional) */}
      {filtersVisible && (
        <ItemFilters
          items={templateItemsAsItems}
          tagTypes={mockTagTypes}
          tags={mockTags}
          tagsWithDepth={mockTagsWithDepth}
          filterState={filterState}
          onFilterStateChange={setFilterState}
          hideVendorFilter
          hideRecipeFilter
          hideEditTagsLink
        />
      )}

      {/* Filter status (conditional) */}
      {isFiltered && (
        <div className="flex items-center justify-between gap-2 h-6 py-1 pl-3">
          <span className="text-xs text-foreground-muted">
            {t('onboarding.itemsBrowser.showing', {
              count: visibleItems.length,
              total: templateItems.length,
            })}
          </span>
          {/* The same button as the shared FilterStatus row */}
          <Button
            type="button"
            variant="neutral-ghost"
            size="xs"
            onClick={handleClearFilters}
          >
            <X />
            {t('onboarding.itemsBrowser.clearFilter')}
          </Button>
        </div>
      )}

      {/* Search input (conditional) */}
      {searchVisible && (
        <>
          <SubrowLine />
          <div className="flex items-center gap-2 px-3">
            {/* Escape clears the text, × clears, and an IME key is the
                IME's (`SearchInput`, design guide *Patterns › Search*) */}
            <SearchInput
              label={t('onboarding.itemsBrowser.searchPlaceholder')}
              value={search}
              onValueChange={setSearch}
              autoFocus
            />
          </div>
        </>
      )}

      {/* The shared "Select all shown" row, as on every list with ticks
          (design guide *Patterns › List Toolbars*, *The select-all
          checkbox*): a subrow with one line above it */}
      {showSelectAll && (
        <>
          <SubrowLine />
          <SelectAllCheckbox
            checked={selectAllChecked}
            disabled={shownKeys.length === 0}
            onSelectShown={() => setShown(true)}
            onDeselectShown={() => setShown(false)}
          />
        </>
      )}

      <div className="h-px bg-accessory-default" />

      {/* Item list */}
      <div className="flex-1 space-y-px mb-4">
        {visibleItems.map((templateItem) => {
          const resolvedName = templateItem.names[language]
          const tags = templateItem.tagKeys
            .map((key) => mockTagMap.get(key))
            .filter((tag): tag is Tag => tag !== undefined)
          const isChecked = selectedKeys.has(templateItem.key)

          return (
            <TemplateItemRow
              key={templateItem.key}
              name={resolvedName}
              tags={tags}
              tagTypes={mockTagTypes}
              isChecked={isChecked}
              isAdded={addedKeys.has(templateItem.key)}
              inHousehold={householdKeys.has(templateItem.key)}
              onToggle={() => {
                const next = new Set(selectedKeys)
                if (isChecked) {
                  next.delete(templateItem.key)
                } else {
                  next.add(templateItem.key)
                }
                onSelectionChange(next)
              }}
            />
          )
        })}
        {checkedOnly.on && visibleItems.length === 0 && (
          <CheckedOnlyEmpty
            text={t('onboarding.itemsBrowser.checkedOnlyEmpty')}
          />
        )}
      </div>
    </div>
  )
}
