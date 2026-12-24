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
import { TagConversionForm } from '@/components/template/TagConversionForm'
import {
  type ConversionPreviewLine,
  TagConversionPreview,
} from '@/components/template/TagConversionPreview'
import { TemplateAddNutrients } from '@/components/template/TemplateAddNutrients'
import { TemplateConvertTags } from '@/components/template/TemplateConvertTags'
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
  useConvertTags,
  useNutrients,
  useReplaceItemNutrients,
} from '@/hooks/useNutrients'
import { usePermissions } from '@/hooks/usePermissions'
import { useItemCountsByTag, useTags, useTagTypes } from '@/hooks/useTags'
import {
  planTemplateAdd,
  type TemplatePlan,
  templateKeysInHousehold,
} from '@/lib/addFromTemplate'
import { sortRowsByName } from '@/lib/catalogNameRows'
import {
  type ConversionDraft,
  conversionPreview,
  conversionRows,
  countMatchingTags,
  defaultConversionDrafts,
  findCompositionTypeId,
  matchTag,
  nutrientMatchIndex,
} from '@/lib/tagConversion'
import { useTemplate } from '@/lib/templateLoader'
import {
  itemsThatCanGetNutrients,
  nutrientLimitsOf,
} from '@/lib/templateNutrients'

export const Route = createFileRoute('/settings/household/template')({
  component: AddFromTemplatePage,
})

type Step =
  | 'overview'
  | 'items'
  | 'vendors'
  | 'preview'
  | 'progress'
  | 'convert'
  | 'convertPreview'

/**
 * Settings › General › Add from template (catalog templates design 7; plan
 * PR T2, task T2.2). Pick items, pick stores, the stock box (off by
 * default, owner answer Q5), the preview, then Add with a progress bar. A
 * picked item gets its template nutrients with it (`useRunTemplatePlan`);
 * items the household has get theirs only through "Add nutrients" (owner
 * change 2026-12-17). The household's composition tags become nutrients
 * through the conversion step (design 10.8, plan PR N4): Review tags, the
 * rows, the preview, then ONE write on Confirm (`useConvertTags`).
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

  // The tag conversion (design 10.8)
  const tagTypes = useTagTypes()
  const tags = useTags()
  const tagCounts = useItemCountsByTag()
  const { convert, isPending: converting } = useConvertTags()
  const [pickedTypeId, setPickedTypeId] = useState<string | undefined>()
  const [drafts, setDrafts] = useState<ConversionDraft[]>([])
  const [convertFailed, setConvertFailed] = useState(false)
  // On at the press, before the write starts (design guide, Forms › While
  // a save runs: the lock starts on the press, never on `isPending`)
  const [confirming, setConfirming] = useState(false)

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

  const matchIndex = useMemo(
    () => nutrientMatchIndex(nutrients.data ?? []),
    [nutrients.data],
  )
  const typeOptions = useMemo(
    () =>
      sortRowsByName(tagTypes.data ?? [], language).map((type) => ({
        id: type.id,
        label: displayName(type),
      })),
    [tagTypes.data, language, displayName],
  )
  // The picked type wins while it exists; else the one named "Composition"
  const typeId =
    pickedTypeId && typeOptions.some((o) => o.id === pickedTypeId)
      ? pickedTypeId
      : findCompositionTypeId(tagTypes.data ?? [])
  const typeTags = useMemo(
    () =>
      sortRowsByName(
        (tags.data ?? []).filter((tag) => tag.typeId === typeId),
        language,
      ),
    [tags.data, typeId, language],
  )
  const nutrientOptions = useMemo(
    () =>
      (nutrients.data ?? [])
        .filter((n) => !n.retired)
        .map((n) => ({ ref: n.ref, label: displayName(n) }))
        .sort((a, b) => a.label.localeCompare(b.label, language)),
    [nutrients.data, displayName, language],
  )
  const openConversion = () => {
    if (!typeId) return
    setConvertFailed(false)
    setDrafts(defaultConversionDrafts(typeTags, typeId, matchIndex))
    setStep('convert')
  }
  const previewLines = (): ConversionPreviewLine[] => {
    const byRef = new Map((nutrients.data ?? []).map((n) => [n.ref, n]))
    const nameOfRef = (ref: string | null) => {
      const nutrient = ref ? byRef.get(ref) : undefined
      return nutrient ? displayName(nutrient) : null
    }
    return conversionPreview(
      drafts,
      typeTags,
      tagCounts.data,
      nutrients.data ?? [],
    ).map((row) => ({
      tagId: row.tagId,
      tagName: displayName({ names: row.tagNames }),
      itemCount: row.itemCount,
      action: row.action,
      nutrientName: nameOfRef(row.nutrientRef),
      shownName: row.shownNames ? displayName({ names: row.shownNames }) : null,
      parentName: nameOfRef(row.parentRef),
    }))
  }
  const confirmConversion = async () => {
    if (confirming) return
    setConfirming(true)
    setConvertFailed(false)
    try {
      const done = await convert(
        conversionRows(drafts, typeTags, nutrients.data ?? []),
      )
      toast.success(
        t('addFromTemplate.convert.done', {
          count: done.deleted,
        }),
      )
      if (done.skipped.length > 0) {
        toast.warning(
          t('addFromTemplate.convert.skipped', { count: done.skipped.length }),
        )
      }
      setStep('overview')
    } catch {
      setConvertFailed(true)
    } finally {
      setConfirming(false)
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
  } else if (step === 'convert') {
    body = (
      <TagConversionForm
        tags={typeTags.map((tag) => ({
          tagId: tag.id,
          label: displayName(tag),
          itemCount: tagCounts.data.get(tag.id) ?? 0,
          matchRef: matchTag(tag, matchIndex),
        }))}
        drafts={drafts}
        onDraftsChange={setDrafts}
        nutrients={nutrientOptions}
        onBack={() => setStep('overview')}
        onPreview={() => {
          setConvertFailed(false)
          setStep('convertPreview')
        }}
      />
    )
  } else if (step === 'convertPreview') {
    body = (
      <TagConversionPreview
        lines={previewLines()}
        onBack={() => setStep('convert')}
        onConfirm={confirmConversion}
        isConverting={confirming || converting}
        error={convertFailed}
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
        <TemplateConvertTags
          typeOptions={typeOptions}
          typeId={typeId}
          onTypeChange={setPickedTypeId}
          tagCount={typeTags.length}
          matchCount={
            typeId ? countMatchingTags(typeTags, typeId, matchIndex) : 0
          }
          onReview={openConversion}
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
