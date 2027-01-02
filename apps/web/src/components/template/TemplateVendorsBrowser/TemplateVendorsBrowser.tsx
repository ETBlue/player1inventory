import { ArrowLeft, X } from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  CheckedOnlyEmpty,
  CheckedOnlyToggle,
} from '@/components/shared/CheckedOnlyToggle'
import { SearchInput } from '@/components/shared/SearchInput'
import { SelectAllCheckbox } from '@/components/shared/SelectAllCheckbox'
import { SubrowLine } from '@/components/shared/SubrowLine'
import { Toolbar } from '@/components/shared/Toolbar'
import { Button } from '@/components/ui/button'
import type { TemplateVendor } from '@/data/template/types'
import { useCheckedOnlyView } from '@/hooks/useCheckedOnlyView'
import { convertDetectedLanguage } from '@/lib/language'
import { useTemplate } from '@/lib/templateLoader'
import { namesInclude } from '@/types'
import { TemplateVendorRow } from './TemplateVendorRow'

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

// No rows while the template loads (`lib/templateLoader.ts`)
const NO_VENDORS: readonly TemplateVendor[] = []

interface TemplateVendorsBrowserProps {
  selectedKeys: Set<string>
  onSelectionChange: (keys: Set<string>) => void
  onBack: () => void
  /** Template stores the household has already ("In the household") */
  householdKeys?: ReadonlySet<string>
  /** Show each store's link count ("Add from template", design 7.2) */
  showLinks?: boolean
}

const NO_KEYS: ReadonlySet<string> = new Set()

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function TemplateVendorsBrowser({
  selectedKeys,
  onSelectionChange,
  onBack,
  householdKeys = NO_KEYS,
  showLinks = false,
}: TemplateVendorsBrowserProps) {
  const { t, i18n } = useTranslation()
  // Read the language from i18next, the same source useOnboardingSetup uses.
  // Not useLanguage(): that hook reads localStorage once and calls
  // i18n.changeLanguage on mount, so the names would not follow a later
  // language change, and a list that only shows names would write the language.
  const language = convertDetectedLanguage(i18n.language ?? 'en')

  // The stores load on demand; the list is empty for that moment
  const templateVendors = useTemplate()?.templateVendors ?? NO_VENDORS
  const [search, setSearch] = useState('')

  // ---------------------------------------------------------------------------
  // Filtering
  // ---------------------------------------------------------------------------
  // "Checked only" (design guide *Patterns › List Toolbars*, *Checked only*).
  // A pick has no saved state here, so a tick never moves a row.
  const checkedOnly = useCheckedOnlyView(
    useMemo(() => [...selectedKeys], [selectedKeys]),
    useCallback((key: string) => selectedKeys.has(key), [selectedKeys]),
  )

  const matchedVendors = useMemo(() => {
    const q = search.trim()
    if (!q) return templateVendors
    // Both languages, so "costco" finds 好市多 in a TW onboarding.
    return templateVendors.filter((vendor) => namesInclude(vendor.names, q))
  }, [templateVendors, search])
  const visibleVendors = matchedVendors.filter((vendor) =>
    checkedOnly.shows(vendor.key),
  )

  // ---------------------------------------------------------------------------
  // Selection handlers
  // ---------------------------------------------------------------------------
  // The rows "Select all shown" changes: the shown rows that can be picked
  const shownKeys = visibleVendors.map((vendor) => vendor.key)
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
  const handleClearFilter = () => {
    setSearch('')
    checkedOnly.off()
  }

  // "Checked only" hides rows, so it is a filter: it counts here, in the
  // "Showing" row and for "Select all shown" (design guide *Patterns › List
  // Toolbars*, *Checked only* and *The select-all checkbox*)
  const isFiltered = search.trim().length > 0 || checkedOnly.on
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
          {t('onboarding.vendorsBrowser.selected', {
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
          aria-label={t('onboarding.vendorsBrowser.clearSelection')}
          onClick={handleClearSelection}
        >
          <span className="hidden lg:inline">
            {t('onboarding.vendorsBrowser.clearSelection')}
          </span>
        </Button>
      </Toolbar>

      {/* Row 2, the filter group: Checked only, then the search field last */}
      <Toolbar className="bg-transparent border-none">
        <CheckedOnlyToggle
          pressed={checkedOnly.on}
          onToggle={checkedOnly.toggle}
        />
        {/* Escape clears the text, × clears, and an IME key is the IME's
            (`SearchInput`, design guide *Patterns › Search*) */}
        <SearchInput
          label={t('onboarding.vendorsBrowser.searchPlaceholder')}
          value={search}
          onValueChange={setSearch}
          className="flex-1 -my-2"
        />
      </Toolbar>

      {/* Filter status (conditional): the only subrow here, because the
          search field is in row 2. It starts with ONE line above it, and the
          header's own line follows it (toolbar subrow lines design). */}
      {isFiltered && (
        <>
          <SubrowLine />
          <div className="flex items-center justify-between gap-2 h-6 py-1 pl-3">
            <span className="text-xs text-foreground-muted">
              {t('onboarding.vendorsBrowser.showing', {
                count: visibleVendors.length,
                total: templateVendors.length,
              })}
            </span>
            {/* The same button as the shared FilterStatus row */}
            <Button
              type="button"
              variant="neutral-ghost"
              size="xs"
              onClick={handleClearFilter}
            >
              <X />
              {t('onboarding.vendorsBrowser.clearFilter')}
            </Button>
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

      {/* Vendor list */}
      <div className="flex-1 mb-4 space-y-px">
        {visibleVendors.map((templateVendor) => {
          const resolvedName = templateVendor.names[language]
          const isChecked = selectedKeys.has(templateVendor.key)

          return (
            <TemplateVendorRow
              key={templateVendor.key}
              name={resolvedName}
              isChecked={isChecked}
              inHousehold={householdKeys.has(templateVendor.key)}
              {...(showLinks ? { linkCount: templateVendor.links.length } : {})}
              onToggle={() => {
                const next = new Set(selectedKeys)
                if (isChecked) {
                  next.delete(templateVendor.key)
                } else {
                  next.add(templateVendor.key)
                }
                onSelectionChange(next)
              }}
            />
          )
        })}
        {checkedOnly.on && visibleVendors.length === 0 && (
          <CheckedOnlyEmpty
            text={t('onboarding.vendorsBrowser.checkedOnlyEmpty')}
          />
        )}
      </div>
    </div>
  )
}
