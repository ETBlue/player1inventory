import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { ArrowLeft } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { TemplateItemsBrowser } from '@/components/onboarding/TemplateItemsBrowser'
import { TemplateOverview } from '@/components/onboarding/TemplateOverview'
import { TemplateVendorsBrowser } from '@/components/onboarding/TemplateVendorsBrowser'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { ReadOnlyNote } from '@/components/shared/ReadOnlyNote'
import { Toolbar } from '@/components/shared/Toolbar'
import { TemplateNutrientStep } from '@/components/template/TemplateNutrientStep'
import { TemplatePreview } from '@/components/template/TemplatePreview'
import {
  type TemplateAddResult,
  TemplateProgress,
} from '@/components/template/TemplateProgress'
import { TemplateStockBox } from '@/components/template/TemplateStockBox'
import { Button } from '@/components/ui/button'
import {
  useRunTemplatePlan,
  useTemplateHousehold,
  useTemplateStockTarget,
} from '@/hooks/useAddFromTemplate'
import { useAppNavigation } from '@/hooks/useAppNavigation'
import { useAppLanguage, useDisplayName } from '@/hooks/useDisplayName'
import {
  useAllItemNutrients,
  useNutrients,
  useUpsertItemNutrients,
} from '@/hooks/useNutrients'
import { usePermissions } from '@/hooks/usePermissions'
import {
  planTemplateAdd,
  type TemplatePlan,
  templateItemOf,
  templateKeysInHousehold,
} from '@/lib/addFromTemplate'
import {
  acceptAllSuggested,
  allNutrientSuggestionsOf,
  type NutrientSuggestionGroup,
  openNutrientSuggestions,
  rowsOfDecisions,
  type SuggestionDecision,
} from '@/lib/nutrientSuggestions'
import { useTemplate } from '@/lib/templateLoader'

export const Route = createFileRoute('/settings/household/template')({
  component: AddFromTemplatePage,
})

type Step =
  | 'overview'
  | 'items'
  | 'vendors'
  | 'nutrients'
  | 'preview'
  | 'progress'

/**
 * Settings › General › Add from template (catalog templates design 7; plan
 * PR T2, task T2.2). Pick items, pick stores, the nutrient suggestions
 * (design 10.3.5, plan PR N3b: nothing accepted by default; the choices are
 * written after the plan, in one call), the stock box (off by default,
 * owner answer Q5), the preview, then Add with a progress bar.
 * Cloud: household `owner` or `manager` (the bulk imports ask `manager`);
 * a `member` sees a read-only note. Local: always.
 */
export function AddFromTemplatePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { goBack } = useAppNavigation('/settings/household')
  const { roleKnown, canEditCatalog } = usePermissions()
  const template = useTemplate()
  const { catalog } = useTemplateHousehold()
  const stockTarget = useTemplateStockTarget()
  const run = useRunTemplatePlan()
  const language = useAppLanguage()
  const displayName = useDisplayName()
  const nutrients = useNutrients()
  const itemNutrients = useAllItemNutrients()
  const { upsertItemNutrients } = useUpsertItemNutrients()

  const [step, setStep] = useState<Step>('overview')
  const [itemKeys, setItemKeys] = useState<Set<string>>(new Set())
  const [vendorKeys, setVendorKeys] = useState<Set<string>>(new Set())
  const [stockOn, setStockOn] = useState(false)
  const [plan, setPlan] = useState<TemplatePlan | undefined>()
  const [progress, setProgress] = useState({ done: 0, total: 0 })
  const [result, setResult] = useState<TemplateAddResult | undefined>()
  const [failed, setFailed] = useState(false)
  const [decisions, setDecisions] = useState<Map<string, SuggestionDecision>>(
    new Map(),
  )

  const inHousehold = useMemo(
    () =>
      template && catalog
        ? templateKeysInHousehold(template, catalog)
        : undefined,
    [template, catalog],
  )

  // The nutrient suggestions (design 10.3.5): the picked new items, and the
  // household's items that match a template item and have open suggestions
  const allNutrients = nutrients.data
  const nutrientsByRef = useMemo(
    () => new Map((allNutrients ?? []).map((n) => [n.ref, n])),
    [allNutrients],
  )
  const picked = useMemo((): NutrientSuggestionGroup[] => {
    if (!template || !allNutrients || !inHousehold) return []
    return template.templateItems
      .filter(
        (item) => itemKeys.has(item.key) && !inHousehold.items.has(item.key),
      )
      .map((item) => ({
        key: `new:${item.key}`,
        label: displayName({ names: item.names }),
        suggestions: allNutrientSuggestionsOf(item, allNutrients),
      }))
      .filter((group) => group.suggestions.length > 0)
  }, [template, allNutrients, inHousehold, itemKeys, displayName])
  const yours = useMemo((): NutrientSuggestionGroup[] => {
    if (!template || !allNutrients || !catalog || !itemNutrients.data) return []
    const stored = itemNutrients.data
    return catalog.items
      .map((item) => ({
        key: `item:${item.id}`,
        label: displayName(item),
        suggestions: openNutrientSuggestions(
          allNutrientSuggestionsOf(
            templateItemOf(item, template.templateItems),
            allNutrients,
          ),
          stored.get(item.id) ?? [],
        ),
      }))
      .filter((group) => group.suggestions.length > 0)
  }, [template, allNutrients, catalog, itemNutrients.data, displayName])
  const groups = [...picked, ...yours]
  const shownDecisions = rowsOfDecisions(groups, decisions, (key) => key)
  const nutrientCounts = {
    accepted: shownDecisions.filter((row) => row.level !== 'declined').length,
    declined: shownDecisions.filter((row) => row.level === 'declined').length,
  }

  // The household's own stores start ticked (design 7.2 step 2), once
  const ticked = useRef(false)
  useEffect(() => {
    if (ticked.current || !inHousehold) return
    ticked.current = true
    setVendorKeys(new Set(inHousehold.vendors))
  }, [inHousehold])

  const stockLocationName =
    stockTarget.state === 'ready' ? stockTarget.locationName : undefined

  const openPreview = () => {
    if (!template || !catalog) return
    setFailed(false)
    setPlan(
      planTemplateAdd(template, catalog, {
        itemKeys: [...itemKeys],
        vendorKeys: [...vendorKeys],
        stockAt:
          stockOn && stockTarget.state === 'ready'
            ? stockTarget.locationId
            : undefined,
        language,
      }),
    )
    setStep('preview')
  }

  const add = async () => {
    if (!plan) return
    setFailed(false)
    setProgress({ done: 0, total: 0 })
    setStep('progress')
    let itemIds: Map<string, string>
    try {
      itemIds = await run(plan, (done, total) => setProgress({ done, total }))
    } catch {
      setFailed(true)
      setStep('preview')
      return
    }
    // The nutrient choices go after the items exist: one call. Only the
    // DECIDED rows are written (`rowsOfDecisions`)
    try {
      await upsertItemNutrients(
        rowsOfDecisions(groups, decisions, (key) =>
          key.startsWith('new:')
            ? itemIds.get(key.slice('new:'.length))
            : key.slice('item:'.length),
        ),
      )
      setDecisions(new Map())
    } catch {
      toast.error(t('addFromTemplate.nutrients.failed'))
    }
    setResult({
      items: plan.items.length,
      vendors: plan.vendors.length,
      vendorLinks: plan.vendorLinks.length,
    })
  }

  let body: React.ReactNode
  if (roleKnown && !canEditCatalog) {
    body = (
      <ReadOnlyNote text={t('addFromTemplate.managersOnly')} className="p-4" />
    )
  } else if (!template || !catalog || !roleKnown) {
    body = <LoadingSpinner />
  } else if (step === 'items') {
    body = (
      <TemplateItemsBrowser
        selectedKeys={itemKeys}
        onSelectionChange={setItemKeys}
        onBack={() => setStep('overview')}
        {...(inHousehold ? { addedKeys: inHousehold.items } : {})}
      />
    )
  } else if (step === 'vendors') {
    body = (
      <TemplateVendorsBrowser
        selectedKeys={vendorKeys}
        onSelectionChange={setVendorKeys}
        onBack={() => setStep('overview')}
        showLinks
        {...(inHousehold ? { householdKeys: inHousehold.vendors } : {})}
      />
    )
  } else if (step === 'nutrients' && allNutrients) {
    body = (
      <TemplateNutrientStep
        picked={picked}
        yours={yours}
        nutrientsByRef={nutrientsByRef}
        decisions={decisions}
        onDecide={(key, decision) =>
          setDecisions((was) => {
            const next = new Map(was)
            if (decision) next.set(key, decision)
            else next.delete(key)
            return next
          })
        }
        onAcceptAll={() =>
          setDecisions((was) => acceptAllSuggested(groups, was))
        }
        onBack={() => setStep('overview')}
      />
    )
  } else if (step === 'preview' && plan) {
    body = (
      <TemplatePreview
        plan={plan}
        household={catalog}
        stockLocationName={stockLocationName}
        onBack={() => setStep('overview')}
        onAdd={add}
        error={failed}
        nutrients={nutrientCounts}
      />
    )
  } else if (step === 'progress') {
    body = (
      <TemplateProgress
        done={progress.done}
        total={progress.total}
        result={result}
        onGoToPantry={() => navigate({ to: '/', search: {} })}
        onGoToStores={() => navigate({ to: '/settings/household/vendors' })}
      />
    )
  } else {
    body = (
      <TemplateOverview
        title={t('addFromTemplate.title')}
        confirmLabel={t('addFromTemplate.preview')}
        confirmDisabled={stockTarget.state === 'waiting'}
        selectedItemCount={itemKeys.size}
        selectedVendorCount={vendorKeys.size}
        totalItemCount={template.templateItems.length}
        totalVendorCount={template.templateVendors.length}
        onEditItems={() => setStep('items')}
        onEditVendors={() => setStep('vendors')}
        onBack={goBack}
        onConfirm={openPreview}
        {...(allNutrients
          ? {
              nutrientRow: {
                total: groups.reduce((n, g) => n + g.suggestions.length, 0),
                decided: shownDecisions.length,
                onEdit: () => setStep('nutrients'),
              },
            }
          : {})}
      >
        <TemplateStockBox
          target={stockTarget}
          checked={stockOn}
          onCheckedChange={setStockOn}
        />
      </TemplateOverview>
    )
  }

  return (
    <div className="h-[100cqh] grid grid-rows-[auto_1fr]">
      <Toolbar>
        {/* Mobile only, like the other household pages: on desktop the
            household sidebar has Back */}
        <Button
          variant="neutral-ghost"
          size="icon"
          className="lg:hidden"
          aria-label={t('common.goBack')}
          onClick={goBack}
        >
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <h1 className="lg:px-3 min-w-0 truncate">
          {t('addFromTemplate.title')}
        </h1>
        <span className="h-8" />
      </Toolbar>
      <div className="overflow-y-auto [container-type:size]">{body}</div>
    </div>
  )
}
