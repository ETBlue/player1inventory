import { useMutation } from '@tanstack/react-query'
import i18next from 'i18next'
import { planTemplateAdd } from '@/lib/addFromTemplate'
import { convertDetectedLanguage } from '@/lib/language'
import { loadTemplate } from '@/lib/templateLoader'
import { useRunTemplatePlan, useTemplateHousehold } from './useAddFromTemplate'

interface OnboardingSetupInput {
  itemKeys: string[]
  vendorKeys: string[]
  /**
   * Stock the new items at this location (the stock box, on by default in
   * onboarding). Absent: the items go into the catalog only. The route
   * passes only a location from the loaded list
   * (`useTemplateStockTarget`), never the `'local'` sentinel in cloud.
   */
  stockAt?: string | undefined
  onProgress?: (pct: number) => void
}

/**
 * The onboarding write (catalog templates plan PR T2, task T2.3): the same
 * "Add from template" as Settings (`lib/addFromTemplate.ts`), in both modes.
 * Until T2 it wrote Dexie only, also in cloud mode (issue #347), made every
 * template tag, and always stocked at `'local'`.
 *
 * Names come from the template (`row.names`): every row gets both languages
 * (decision D9), and its mirror `name` is the onboarding language: the
 * language i18next shows when the mutation runs. The welcome step sets it.
 * This runs inside an async mutationFn, so it reads i18next directly, not a
 * React hook.
 */
export function useOnboardingSetup() {
  const { read } = useTemplateHousehold()
  const run = useRunTemplatePlan()

  return useMutation({
    mutationFn: async ({
      itemKeys,
      vendorKeys,
      stockAt,
      onProgress,
    }: OnboardingSetupInput) => {
      const language = convertDetectedLanguage(i18next.language ?? 'en')
      // The template loads on demand (`lib/templateLoader.ts`); the
      // browsers have loaded it already, so this is at once
      const template = await loadTemplate()
      const plan = planTemplateAdd(template, await read(), {
        itemKeys,
        vendorKeys,
        stockAt,
        language,
      })
      await run(plan, (done, total) => {
        onProgress?.(total === 0 ? 100 : Math.round((done / total) * 100))
      })
      // Ensure 100% is always reported at the end
      onProgress?.(100)
    },
  })
}
