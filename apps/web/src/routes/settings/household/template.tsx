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
import { TemplateAddNutrients } from '@/components/template/TemplateAddNutrients'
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
  useReplaceItemNutrients,
} from '@/hooks/useNutrients'
import { usePermissions } from '@/hooks/usePermissions'
import {
  planTemplateAdd,
  type TemplatePlan,
  templateKeysInHousehold,
} from '@/lib/addFromTemplate'
import { useTemplate } from '@/lib/templateLoader'
import {
  itemsThatCanGetNutrients,
  nutrientLimitsOf,
} from '@/lib/templateNutrients'

export const Route = createFileRoute('/settings/household/template')({
  component: AddFromTemplatePage,
})

type Step = 'overview' | 'items' | 'vendors' | 'preview' | 'progress'

/**
 * Settings › General › Add from template (catalog templates design 7; plan
 * PR T2, task T2.2). Pick items, pick stores, the stock box (off by
 * default, owner answer Q5), the preview, then Add with a progress bar. A
 * picked item gets its template nutrients with it (`useRunTemplatePlan`);
 * items the household has get theirs only through "Add nutrients" (owner
 * change 2026-12-17).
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
  const { replaceItemNutrients, isPending: addingNutrients } =
    useReplaceItemNutrients()

  const [step, setStep] = useState<Step>('overview')
  const [itemKeys, setItemKeys] = useState<Set<string>>(new Set())
  const [vendorKeys, setVendorKeys] = useState<Set<string>>(new Set())
  const [stockOn, setStockOn] = useState(false)
  const [plan, setPlan] = useState<TemplatePlan | undefined>()
  const [progress, setProgress] = useState({ done: 0, total: 0 })
  const [result, setResult] = useState<TemplateAddResult | undefined>()
  const [failed, setFailed] = useState(false)

  const inHousehold = useMemo(
    () =>
      template && catalog
        ? templateKeysInHousehold(template, catalog)
        : undefined,
    [template, catalog],
  )

  // The household's items that match a template item with nutrients and
  // have none: "Add nutrients" writes them all, in one call. Nothing is
  // written before the press
  const canGetNutrients = useMemo(
    () =>
      template && catalog && itemNutrients.data
        ? itemsThatCanGetNutrients(
            catalog.items,
            itemNutrients.data,
            template.templateItems,
            nutrientLimitsOf(nutrients.data),
          )
        : [],
    [template, catalog, itemNutrients.data, nutrients.data],
  )
  const addNutrients = async () => {
    try {
      await replaceItemNutrients(
        canGetNutrients.map(({ item, rows }) => ({
          itemId: item.id,
          rows,
          dropsRows: false,
        })),
      )
      toast.success(
        t('addFromTemplate.nutrients.added', { count: canGetNutrients.length }),
      )
    } catch {
      toast.error(t('addFromTemplate.nutrients.failed'))
    }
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
    try {
      await run(plan, (done, total) => setProgress({ done, total }))
      setResult({
        items: plan.items.length,
        vendors: plan.vendors.length,
        vendorLinks: plan.vendorLinks.length,
      })
    } catch {
      setFailed(true)
      setStep('preview')
    }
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
  } else if (step === 'preview' && plan) {
    body = (
      <TemplatePreview
        plan={plan}
        household={catalog}
        stockLocationName={stockLocationName}
        onBack={() => setStep('overview')}
        onAdd={add}
        error={failed}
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
      >
        <TemplateStockBox
          target={stockTarget}
          checked={stockOn}
          onCheckedChange={setStockOn}
        />
        <TemplateAddNutrients
          itemNames={canGetNutrients.map(({ item }) => displayName(item))}
          onAdd={addNutrients}
          pending={addingNutrients}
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
