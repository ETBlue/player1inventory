import { useMutation, useQueryClient } from '@tanstack/react-query'
import i18next from 'i18next'
import { templateUnits, type UnitKey } from '@/data/units'
import {
  createItem,
  createTag,
  createTagType,
  createVendor,
} from '@/db/operations'
import { convertDetectedLanguage, type Language } from '@/lib/language'
import { loadTemplate } from '@/lib/templateLoader'
import type { LocalizedNames, TagColor } from '@/types'

// The unit table by key, so a template item's unit key gives its names.
const unitNamesByKey = new Map<UnitKey, Record<Language, string>>(
  templateUnits.map((unit) => [unit.key, unit.names]),
)

/**
 * One unit of a template item for `createItem`: the map with both languages
 * (decision D9) and the name in the onboarding language as the mirror. No
 * key: no unit, so nothing is sent.
 */
function unitFields(
  field: 'packageUnit' | 'measurementUnit',
  key: UnitKey | undefined,
  language: Language,
): Record<string, string | LocalizedNames> {
  const names = key === undefined ? undefined : unitNamesByKey.get(key)
  if (names === undefined) return {}
  return { [`${field}Names`]: { ...names }, [field]: names[language] }
}

/**
 * The names of a template row: both languages (decision D9, also when they
 * are the same, like IKEA), and the name in the onboarding language. The
 * local writers keep the sent `name` as the mirror when it is one of the
 * map's names (`mirrorWithMap` in lib/catalogNameWrites.ts). Since catalog
 * names PR 4 the screens show the map in the app language, not the mirror;
 * the mirror is still what an old bundle or an old backup reader sees.
 */
function templateNames(
  names: Record<Language, string>,
  language: Language,
): { names: LocalizedNames; name: string } {
  return { names: { ...names }, name: names[language] }
}

interface OnboardingSetupInput {
  itemKeys: string[]
  vendorKeys: string[]
  onProgress?: (pct: number) => void
}

/**
 * Hook for bulk-creating template data during onboarding.
 *
 * Creates entities in this order:
 * 1. Tag types (2 total from templateTagTypes)
 * 2. Tags — top-level (no parentKey) first, then children by depth
 * 3. Selected items with resolved tag IDs
 * 4. Selected vendors
 *
 * Names come from the template data (`row.names`): every row gets both
 * languages (decision D9), and its mirror `name` is the onboarding
 * language: the language i18next shows when the mutation runs. The welcome
 * step sets it. This runs inside an async mutationFn, so it reads i18next
 * directly, not a React hook.
 *
 * Local-mode only: this hook is always used before the user has set up
 * cloud mode, so it writes directly to Dexie via db operations.
 */
export function useOnboardingSetup() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({
      itemKeys,
      vendorKeys,
      onProgress,
    }: OnboardingSetupInput) => {
      const language = convertDetectedLanguage(i18next.language ?? 'en')
      // The template loads on demand (`lib/templateLoader.ts`); the
      // browsers have loaded it already, so this is at once
      const { templateItems, templateTags, templateTagTypes, templateVendors } =
        await loadTemplate()
      const selectedItems = templateItems.filter((item) =>
        itemKeys.includes(item.key),
      )
      const selectedVendors = templateVendors.filter((vendor) =>
        vendorKeys.includes(vendor.key),
      )

      // Total entities to create: 2 tag types + all tags + selected items + selected vendors
      const totalCount =
        2 + templateTags.length + selectedItems.length + selectedVendors.length
      let createdCount = 0

      const reportProgress = () => {
        if (onProgress) {
          onProgress(Math.round((createdCount / totalCount) * 100))
        }
      }

      // Step 1: Create tag types — track key → id for use in tags
      const tagTypeIdByKey = new Map<string, string>()
      for (const tt of templateTagTypes) {
        const created = await createTagType({
          ...templateNames(tt.names, language),
          color: tt.color as TagColor,
        })
        tagTypeIdByKey.set(tt.key, created.id)
        createdCount++
        reportProgress()
      }

      // Step 2: Create tags in BFS order (top-level first, then children by depth)
      const tagIdByKey = new Map<string, string>()

      // Separate top-level tags from children
      const topLevelTags = templateTags.filter((t) => !t.parentKey)
      const childTags = templateTags.filter((t) => !!t.parentKey)

      // Process tags level by level (BFS) — top-level first, then their children, etc.
      let pending = topLevelTags
      let remaining = childTags

      while (pending.length > 0) {
        for (const tag of pending) {
          const typeId = tagTypeIdByKey.get(tag.typeKey)
          if (!typeId) continue

          const tagInput: {
            names: LocalizedNames
            name: string
            typeId: string
            parentId?: string
          } = { ...templateNames(tag.names, language), typeId }

          if (tag.parentKey !== undefined) {
            const parentId = tagIdByKey.get(tag.parentKey)
            if (parentId !== undefined) {
              tagInput.parentId = parentId
            }
          }

          const created = await createTag(tagInput)
          tagIdByKey.set(tag.key, created.id)
          createdCount++
          reportProgress()
        }

        // Find the next level: children whose parentKey has now been resolved
        const nextLevel = remaining.filter(
          (t) => t.parentKey !== undefined && tagIdByKey.has(t.parentKey),
        )
        remaining = remaining.filter(
          (t) => !(t.parentKey !== undefined && tagIdByKey.has(t.parentKey)),
        )
        pending = nextLevel
      }

      // Step 3: Create selected items with resolved tag IDs
      for (const templateItem of selectedItems) {
        const tagIds = templateItem.tagKeys
          .map((key) => tagIdByKey.get(key))
          .filter((id): id is string => id !== undefined)

        // Units, amounts and the consume step come from the template item
        // (design decisions D15, D21). A unit is stored as its name in the
        // onboarding language (the mirror) and a map with both languages,
        // read from the unit table by its key.
        // `targetQuantity` is one package, counted in `targetUnit` (D25): `1`
        // for 'package', `amountPerPackage` for 'measurement' (milk: 936 mL).
        // template.test.ts checks every measurement item has an amount, so the
        // `?? 1` is only there for the type.
        const targetQuantity =
          templateItem.targetUnit === 'measurement'
            ? (templateItem.amountPerPackage ?? 1)
            : 1
        await createItem({
          ...templateNames(templateItem.names, language),
          tagIds,
          ...unitFields('packageUnit', templateItem.packageUnit, language),
          ...unitFields(
            'measurementUnit',
            templateItem.measurementUnit,
            language,
          ),
          ...(templateItem.amountPerPackage !== undefined
            ? { amountPerPackage: templateItem.amountPerPackage }
            : {}),
          targetUnit: templateItem.targetUnit,
          consumeAmount: templateItem.consumeAmount,
          targetQuantity,
          refillThreshold: 0,
          packedQuantity: 0,
          unpackedQuantity: 0,
        })
        createdCount++
        reportProgress()
      }

      // Step 4: Create selected vendors
      for (const templateVendor of selectedVendors) {
        await createVendor(templateNames(templateVendor.names, language))
        createdCount++
        reportProgress()
      }

      // Ensure 100% is always reported at the end
      if (onProgress) {
        onProgress(100)
      }
    },

    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tagTypes'] })
      queryClient.invalidateQueries({ queryKey: ['tags'] })
      queryClient.invalidateQueries({ queryKey: ['items'] })
      queryClient.invalidateQueries({ queryKey: ['vendors'] })
    },
  })
}
