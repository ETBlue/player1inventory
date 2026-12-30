// The display helpers for catalog names (catalog names, plan task D.1;
// design *Display: one helper*).
//
// The language comes from i18next (`i18n.language`), NOT from
// `useLanguage()`. `useLanguage()` reads the stored language once and sets
// the language on mount, so names would not follow a language change, and a
// display hook would write the language (found in the review of PR 1 task
// T.2). A caller outside React (a sort, a log label) passes the language
// itself; `useAppLanguage()` gives it to a component.
//
// `names` is still OPTIONAL in the types (PR 3, task W.1), and a test
// fixture or an old row may have only `name`. So both hooks fall back to the
// old single field, the same rule as the read boundary (`namesOrLegacy` and
// `withItemNames` in `lib/catalogRows.ts`).
import { useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { rowUnitNames, type UnitRow } from '@/lib/catalogNameRows'
import { namesOrLegacy } from '@/lib/catalogRows'
import { convertDetectedLanguage, type Language } from '@/lib/language'
import { displayName, type LocalizedNames, namesFromLegacyName } from '@/types'

/** A catalog row as the display helper reads it. */
export interface NamedRow {
  names?: LocalizedNames | null
  /** The old single name. Read only when `names` holds no name. */
  name?: string | null
}

/** The unit fields of an item as `useUnitName` reads them. */
export interface PackageUnitRow {
  packageUnitNames?: LocalizedNames | null
  /** The old single value. Read only when `packageUnitNames` is missing. */
  packageUnit?: string | null
}

/** The app language, following every language change. Writes nothing. */
export function useAppLanguage(): Language {
  const { i18n } = useTranslation()
  return convertDetectedLanguage(i18n.language ?? 'en')
}

/**
 * Returns a function that gives the name to show for a catalog row: the
 * name in the app language, else the first name in `NAME_LANGUAGES` order
 * (decision 6). `''` only when the row has no name at all.
 */
export function useDisplayName(): (row: NamedRow) => string {
  const language = useAppLanguage()
  return useCallback(
    (row: NamedRow) =>
      displayName(namesOrLegacy(row.names, row.name), language),
    [language],
  )
}

/** The functions `useUnitName` returns. */
export interface UnitNameHelpers {
  /**
   * The shown name of one unit map (a package or a measurement unit). `''`
   * when the item has no such unit. A missing map falls back to `legacy`
   * (the old single value); an EMPTY map means "no unit" and does not.
   */
  unit: (
    names: LocalizedNames | null | undefined,
    legacy?: string | null,
  ) => string
  /**
   * The shown package unit of an item. When it has none: the translated
   * default unit (`common.defaultPackageUnit`, "pack" / 包). The stored value
   * `DEFAULT_PACKAGE_UNIT` does not change.
   */
  packageUnit: (item: PackageUnitRow) => string
  /**
   * The unit an item's amounts are counted in: its stock line, and the
   * amount a recipe uses (cooking takes that amount in this unit). The
   * measurement unit when the item is tracked by measurement and has one,
   * else the package unit (with its default).
   */
  amountUnit: (item: UnitRow & { targetUnit?: string | null }) => string
  /** The translated default package unit alone (for group totals). */
  defaultPackageUnit: string
}

/** The unit names of an item, in the app language. */
export function useUnitName(): UnitNameHelpers {
  const { t } = useTranslation()
  const language = useAppLanguage()
  const defaultPackageUnit = t('common.defaultPackageUnit')
  return useMemo(() => {
    const unit: UnitNameHelpers['unit'] = (names, legacy) =>
      displayName(names ?? namesFromLegacyName(legacy), language)
    const packageUnit: UnitNameHelpers['packageUnit'] = (item) =>
      unit(item.packageUnitNames, item.packageUnit) || defaultPackageUnit
    return {
      unit,
      packageUnit,
      amountUnit: (item) => {
        const measurement =
          item.targetUnit === 'measurement'
            ? unit(rowUnitNames(item, 'measurementUnit'))
            : ''
        return measurement || packageUnit(item)
      },
      defaultPackageUnit,
    }
  }, [language, defaultPackageUnit])
}
