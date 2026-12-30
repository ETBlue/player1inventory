import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { ArrowLeft, FlaskConical, Siren } from 'lucide-react'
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
import {
  type PackForm,
  TemplatePackSettings,
} from '@/components/template/TemplatePackSettings'
import { TemplatePackStart } from '@/components/template/TemplatePackStart'
import { TemplatePackSummary } from '@/components/template/TemplatePackSummary'
import { TemplatePreview } from '@/components/template/TemplatePreview'
import {
  type TemplateAddResult,
  TemplateProgress,
} from '@/components/template/TemplateProgress'
import { TemplateSectionView } from '@/components/template/TemplateSectionView'
import { TemplateStockBox } from '@/components/template/TemplateStockBox'
import { Button } from '@/components/ui/button'
import type { EmergencyPack } from '@/data/template/types'
import { useActiveLocation } from '@/hooks/useActiveLocation'
import {
  useRunTemplatePlan,
  useStockedItemIdsAt,
  useTemplateHousehold,
  useTemplateStockTarget,
} from '@/hooks/useAddFromTemplate'
import { useAppNavigation } from '@/hooks/useAppNavigation'
import { useDataMode } from '@/hooks/useDataMode'
import { useAppLanguage, useDisplayName } from '@/hooks/useDisplayName'
import { useLocationSort } from '@/hooks/useLocationSort'
import { useLocations, useMaxLocationDepth } from '@/hooks/useLocations'
import {
  useAllItemNutrients,
  useConvertTags,
  useNutrients,
  useReplaceItemNutrients,
} from '@/hooks/useNutrients'
import { usePermissions } from '@/hooks/usePermissions'
import { useItemCountsByTag, useTags, useTagTypes } from '@/hooks/useTags'
import {
  planAtLocation,
  planTemplateAdd,
  type TemplatePlan,
  templateKeysInHousehold,
} from '@/lib/addFromTemplate'
import { sortRowsByName } from '@/lib/catalogNameRows'
import {
  canMakePackSubLocation,
  defaultPackParent,
  PACK_DEFAULTS,
  packItems,
  packLocationTarget,
} from '@/lib/emergencyPack'
import { newLocationParents } from '@/lib/locationMove'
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
  | 'packs'
  | 'packSettings'
  | 'packItems'
  | 'nutrients'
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
 *
 * The overview is a short menu (owner decision 2026-12-25): Items, Vendors,
 * Emergency packs and Nutrients, each a row with a one-line summary that
 * opens its own view, plus the stock box and Back / Preview.
 *
 * Emergency packs (emergency supplies addendum 4.3; plan PR T4): in the
 * Emergency packs view, "Go bag" or "Home stockpile" opens the pack
 * settings; Next ticks the pack's rows, and the view shows the pack box.
 * While a pack is in use the overview has no stock box. The
 * preview and Add stock every picked item at the pack location (a new one,
 * an existing one with the same name, or the active one), with the pack's
 * targets. "A new sub-location" (sub-locations plan W4.1) makes the pack
 * location inside a picked parent; it shows only when the person may
 * create a sub-location somewhere (`canMakePackSubLocation`). A location
 * the pack makes turns its three warning switches on (decision N9).
 */
export function AddFromTemplatePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { goBack } = useAppNavigation('/settings/household')
  const { roleKnown, canEditCatalog, canEditLocation, isOrganizerAt } =
    usePermissions()
  const locations = useLocations()
  const { mode } = useDataMode()
  const { sorted } = useLocationSort()
  const maxDepth = useMaxLocationDepth()
  const { activeLocationId } = useActiveLocation()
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

  // The emergency pack (plan PR T4)
  const [editingPack, setEditingPack] = useState<EmergencyPack>('go-bag')
  const [packForm, setPackForm] = useState<PackForm | undefined>()
  // The ticked rows of the pack (owner decision 2026-12-25): picked like
  // items, apart from the normal picks
  const [packKeys, setPackKeys] = useState<Set<string>>(new Set())
  // The pack location a run created, so pressing Add again after a failure
  // stocks there and creates no second one
  const [madeLocation, setMadeLocation] = useState<
    { id: string; name: string } | undefined
  >()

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
      setStep('nutrients')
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

  const activeLocationName =
    stockTarget.state === 'ready' ? stockTarget.locationName : undefined
  // The locations a pack may reuse by name: visible, and stockable by the person
  const packCandidates = useMemo(
    () =>
      (locations.data ?? []).map((location) => ({
        id: location.id,
        name: location.name,
        canStock: canEditLocation(location.id),
        parentId: location.parentId ?? null,
      })),
    [locations.data, canEditLocation],
  )
  // "A new sub-location" (sub-locations plan W4.1): the parents a new
  // location may go inside, with the same disabled rows as the Add location
  // dialog of Settings › Locations. Only when the person may create a
  // sub-location somewhere (cloud: an organizer of a top location; local:
  // always). "None (top location)" is the "A new location" choice instead.
  const parentTargets = useMemo(() => {
    const rows = sorted(locations.data ?? [])
    const organizerRule = mode === 'cloud' ? isOrganizerAt : undefined
    if (maxDepth === undefined || !canMakePackSubLocation(rows, organizerRule))
      return undefined
    return newLocationParents(rows, maxDepth, organizerRule).filter(
      (target) => target.id !== null,
    )
  }, [sorted, locations.data, mode, isOrganizerAt, maxDepth])
  const locationNameOf = (id: string | null) =>
    (locations.data ?? []).find((location) => location.id === id)?.name
  // Where the pack stocks: the active location, the location a failed run
  // made, an existing one with the typed name, or a new one
  const packWhere = (form: PackForm) => {
    if (form.where === 'active' && stockTarget.state === 'ready') {
      return {
        kind: 'existing' as const,
        id: stockTarget.locationId,
        name: stockTarget.locationName,
      }
    }
    if (madeLocation && madeLocation.name === form.locationName) {
      return { kind: 'existing' as const, ...madeLocation }
    }
    if (form.where === 'inside' && form.parentId !== null) {
      return packLocationTarget(
        form.locationName,
        packCandidates,
        form.parentId,
      )
    }
    return packLocationTarget(form.locationName, packCandidates)
  }
  const packLocation = packForm ? packWhere(packForm) : undefined
  // Where the normal picks are stocked: the active location, with the box on
  const stockLocationName =
    stockOn && stockTarget.state === 'ready'
      ? stockTarget.locationName
      : undefined

  const openPack = (pack: EmergencyPack) => {
    setEditingPack(pack)
    setStep('packSettings')
  }
  const packInitial = (): PackForm =>
    packForm && packForm.pack === editingPack
      ? packForm
      : {
          pack: editingPack,
          where: 'new',
          parentId: defaultPackParent(parentTargets ?? [], activeLocationId),
          locationName: t(
            `addFromTemplate.pack.defaultLocation.${editingPack}`,
          ),
          people: PACK_DEFAULTS.people,
          days: PACK_DEFAULTS.days,
          bottleLitres: PACK_DEFAULTS.bottleLitres,
          care: [],
        }
  const packRowKeys = (form: PackForm) =>
    template
      ? packItems(template.templateItems, form).map((item) => item.key)
      : []
  const applyPack = (form: PackForm) => {
    if (!template) return
    // Every row starts ticked; a row the person unticked stays unticked
    const unticked = packForm
      ? packRowKeys(packForm).filter((key) => !packKeys.has(key))
      : []
    setPackKeys(
      new Set(packRowKeys(form).filter((key) => !unticked.includes(key))),
    )
    setPackForm(form)
    setStep('packs')
  }
  const stopPack = () => {
    setPackForm(undefined)
    setPackKeys(new Set())
  }
  const packRows = useMemo(
    () =>
      new Set(
        packForm && template
          ? packItems(template.templateItems, packForm).map((item) => item.key)
          : [],
      ),
    [packForm, template],
  )
  // The household's own items at an existing pack location: no second row,
  // and the preview does not count them
  const stockedAtPack = useStockedItemIdsAt(
    packLocation?.kind === 'existing' ? packLocation.id : undefined,
  )

  const openPreview = () => {
    if (!template || !catalog) return
    setFailed(false)
    setPlan(
      planTemplateAdd(template, catalog, {
        itemKeys: [...itemKeys],
        vendorKeys: [...vendorKeys],
        // The normal picks go where they go without a pack
        stockAt:
          stockOn && stockTarget.state === 'ready'
            ? stockTarget.locationId
            : undefined,
        ...(packForm && packLocation
          ? {
              pack: packForm,
              packItemKeys: [...packKeys],
              ...(packLocation.kind === 'existing'
                ? {
                    packAt: packLocation.id,
                    alreadyStocked: stockedAtPack ?? new Set<string>(),
                  }
                : {
                    newLocationName: packLocation.name,
                    ...(packLocation.parentId !== undefined
                      ? {
                          newLocationParentId: packLocation.parentId,
                          newLocationParentName:
                            locationNameOf(packLocation.parentId) ?? '',
                        }
                      : {}),
                  }),
            }
          : {}),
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
    const packName = plan.newLocation?.name ?? packLocation?.name
    try {
      await run(
        plan,
        (done, total) => setProgress({ done, total }),
        (locationId) => {
          // The location exists now: a second Add stocks there
          const name = plan.newLocation?.name ?? ''
          setMadeLocation({ id: locationId, name })
          setPlan((now) => (now ? planAtLocation(now, locationId) : now))
        },
      )
      setResult({
        items: plan.items.length,
        vendors: plan.vendors.length,
        vendorLinks: plan.vendorLinks.length,
        stocked: [
          ...(stockLocationName !== undefined
            ? [
                {
                  count: plan.stocks.filter((stock) => !stock.inPack).length,
                  location: stockLocationName,
                },
              ]
            : []),
          ...(packName !== undefined
            ? [
                {
                  count: plan.stocks.filter((stock) => stock.inPack).length,
                  location: packName,
                },
              ]
            : []),
        ],
      })
    } catch {
      setFailed(true)
      setStep('preview')
    }
  }

  const matchCount = typeId
    ? countMatchingTags(typeTags, typeId, matchIndex)
    : 0
  /** The one-line summary of the Nutrients row on the overview */
  const nutrientsSummary = () => {
    const parts = [
      ...(canGetNutrients.length > 0
        ? [
            t('addFromTemplate.views.nutrientItems', {
              count: canGetNutrients.length,
            }),
          ]
        : []),
      ...(matchCount > 0
        ? [t('addFromTemplate.views.nutrientTags', { count: matchCount })]
        : []),
    ]
    return parts.length > 0
      ? parts.join(', ')
      : t('addFromTemplate.views.nutrientsNone')
  }

  let body: React.ReactNode
  if (roleKnown && !canEditCatalog) {
    body = (
      <ReadOnlyNote text={t('addFromTemplate.managersOnly')} className="p-4" />
    )
  } else if (!template || !catalog || !roleKnown) {
    body = <LoadingSpinner />
  } else if (step === 'packSettings') {
    body = (
      <TemplatePackSettings
        key={editingPack}
        initial={packInitial()}
        activeLocationName={activeLocationName}
        parentTargets={parentTargets}
        maxDepth={maxDepth}
        existingLocationName={(name, parentId) => {
          const found = packLocationTarget(name, packCandidates, parentId)
          return found.kind === 'existing' ? found.name : undefined
        }}
        onBack={() => setStep('packs')}
        onNext={applyPack}
      />
    )
  } else if (step === 'packs') {
    body = (
      <TemplateSectionView
        title={t('addFromTemplate.pack.heading')}
        icon={<Siren aria-hidden="true" />}
        onBack={() => setStep('overview')}
      >
        {packForm && packLocation ? (
          <TemplatePackSummary
            pack={packForm.pack}
            people={packForm.people}
            days={packForm.days}
            location={{
              name: packLocation.name,
              isNew: packLocation.kind === 'new',
              parentName:
                packLocation.kind === 'new' &&
                packLocation.parentId !== undefined
                  ? (locationNameOf(packLocation.parentId) ?? '')
                  : undefined,
            }}
            pickedCount={packKeys.size}
            totalCount={packRows.size}
            onEditItems={() => setStep('packItems')}
            onChange={() => openPack(packForm.pack)}
            onStop={stopPack}
          />
        ) : (
          <TemplatePackStart onPick={openPack} />
        )}
      </TemplateSectionView>
    )
  } else if (step === 'nutrients') {
    body = (
      <TemplateSectionView
        title={t('addFromTemplate.views.nutrients')}
        icon={<FlaskConical aria-hidden="true" />}
        onBack={() => setStep('overview')}
      >
        {/* The first section needs no line above it: the heading is there */}
        <div className="[&>section:first-child]:mt-0 [&>section:first-child]:border-t-0 [&>section:first-child]:pt-0">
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
            matchCount={matchCount}
            onReview={openConversion}
          />
        </div>
        {canGetNutrients.length === 0 && typeOptions.length === 0 && (
          <p className="text-foreground-muted">
            {t('addFromTemplate.views.nutrientsEmpty')}
          </p>
        )}
      </TemplateSectionView>
    )
  } else if (step === 'packItems') {
    body = (
      <TemplateItemsBrowser
        selectedKeys={packKeys}
        onSelectionChange={setPackKeys}
        onBack={() => setStep('packs')}
        onlyKeys={packRows}
        // A pack stocks the household's own items too, so they can be picked
        {...(inHousehold ? { householdKeys: inHousehold.items } : {})}
      />
    )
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
        packLocationName={packLocation?.name}
        pack={packForm?.pack}
        people={packForm?.people}
        sourceNames={template.emergencySources}
        onBack={() => setStep('overview')}
        onAdd={add}
        error={failed}
        {...(failed && madeLocation && plan.newLocation === undefined
          ? {
              errorText: t('addFromTemplate.pack.errorLocationMade', {
                location: madeLocation.name,
              }),
            }
          : {})}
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
        onBack={() => setStep('nutrients')}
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
        confirmDisabled={
          stockTarget.state === 'waiting' ||
          // Wait for the stock of a reused pack location, or the preview
          // would count rows that are there already
          (packLocation?.kind === 'existing' && stockedAtPack === undefined)
        }
        otherSelectionCount={packForm ? packKeys.size : 0}
        selectedItemCount={itemKeys.size}
        selectedVendorCount={vendorKeys.size}
        totalItemCount={template.templateItems.length}
        totalVendorCount={template.templateVendors.length}
        onEditItems={() => setStep('items')}
        onEditVendors={() => setStep('vendors')}
        onBack={goBack}
        onConfirm={openPreview}
        moreRows={[
          {
            key: 'packs',
            label: t('addFromTemplate.pack.heading'),
            summary: packForm
              ? t('addFromTemplate.views.packInUse', {
                  pack: t(`addFromTemplate.pack.names.${packForm.pack}`),
                  people: t('addFromTemplate.pack.summaryPeople', {
                    count: packForm.people,
                  }),
                  items: t('addFromTemplate.views.packItems', {
                    count: packKeys.size,
                  }),
                })
              : t('addFromTemplate.views.packNone'),
            onClick: () => setStep('packs'),
          },
          {
            key: 'nutrients',
            label: t('addFromTemplate.views.nutrients'),
            summary: nutrientsSummary(),
            onClick: () => setStep('nutrients'),
          },
        ]}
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
