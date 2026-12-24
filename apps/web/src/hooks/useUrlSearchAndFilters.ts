// src/hooks/useUrlSearchAndFilters.ts

import { useRouter, useRouterState } from '@tanstack/react-router'
import { useMemo } from 'react'
import {
  type EffectAxisPick,
  effectPicksParam,
  type MinEvidenceChoice,
  parseEffectPicks,
  parseMinEvidence,
  parseStrongest,
  samePick,
} from '@/lib/effectFilter'
import type { ConsumableFilter, FilterState } from '@/lib/filterUtils'
import {
  type TrackingUnitFilter,
  trackingUnitFromParam,
  trackingUnitParam,
} from '@/lib/trackingUnitFilter'
import type { EvidenceLevel } from '@/types'

// `f_` params that are NOT a tag type: vendor, recipe, consumable, unit and
// the Effects axis (effects, evidence, strongest; plan PR N5) each have their
// own param. A tag type id is a uuid or a cuid, so it cannot be one of these
// words.
const RESERVED_FILTER_KEYS = new Set([
  'vendor',
  'recipe',
  'consumable',
  'unit',
  'effects',
  'evidence',
  'strongest',
])

// The Consumable filter in the URL: `yes`, `no`, or no param (All). Any other
// value also reads as All.
function consumableFilterFrom(value: string | null): ConsumableFilter {
  if (value === 'yes') return 'consumable'
  if (value === 'no') return 'notConsumable'
  return 'all'
}

function buildSearchString(params: URLSearchParams): string {
  const str = params.toString()
  return str ? `?${str}` : ''
}

export function useUrlSearchAndFilters() {
  const router = useRouter()
  const locationSearch = useRouterState({
    select: (s) => s.location.searchStr ?? '',
  })

  const params = useMemo(
    () => new URLSearchParams(locationSearch),
    [locationSearch],
  )

  // Derived state from URL params
  const search = params.get('q') ?? ''
  const isFiltersVisible = params.get('filters') === '1'
  const isTagsVisible = params.get('tags') === '1'

  const filterState = useMemo<FilterState>(() => {
    const state: FilterState = {}
    for (const [key, value] of params.entries()) {
      if (key.startsWith('f_') && value) {
        const k = key.slice(2)
        if (!RESERVED_FILTER_KEYS.has(k)) {
          state[k] = value.split(',').filter(Boolean)
        }
      }
    }
    return state
  }, [params])

  const selectedVendorIds = useMemo(
    () => (params.get('f_vendor') ?? '').split(',').filter(Boolean),
    [params],
  )

  const selectedRecipeIds = useMemo(
    () => (params.get('f_recipe') ?? '').split(',').filter(Boolean),
    [params],
  )

  const consumableFilter = consumableFilterFrom(params.get('f_consumable'))

  // The Unit filter: `f_unit=package`, or one measurement unit as its whole
  // name map (`trackingUnitParam`), so a language change keeps its meaning.
  // Memoised on the param, so the object stays the same between renders.
  const unitParam = params.get('f_unit')
  const trackingUnitFilter = useMemo<TrackingUnitFilter>(
    () => trackingUnitFromParam(unitParam),
    [unitParam],
  )

  // The Effects axis (catalog templates design 10.11): `f_effects` holds the
  // picks, `f_evidence` the `minEvidence` of every pick (absent: every
  // level), `f_strongest` the level button of the count line, which narrows
  // the main list only (design 10.11.3). Memoised on the params.
  const effectsParam = params.get('f_effects')
  const effectPicks = useMemo<EffectAxisPick[]>(
    () => parseEffectPicks(effectsParam),
    [effectsParam],
  )
  const minEvidence = parseMinEvidence(params.get('f_evidence'))
  const strongestLevel = parseStrongest(params.get('f_strongest'))

  // Write helpers — update URL params only (no sessionStorage; state lives in nav history)
  function updateParams(updater: (p: URLSearchParams) => void): void {
    const next = new URLSearchParams(locationSearch)
    updater(next)
    router.history.replace(
      router.state.location.pathname + buildSearchString(next),
    )
  }

  function setSearch(q: string): void {
    updateParams((p) => {
      if (q) p.set('q', q)
      else p.delete('q')
    })
  }

  function setFilterState(state: FilterState): void {
    updateParams((p) => {
      // Remove existing tag filter params (but preserve vendor/recipe params)
      for (const key of [...p.keys()]) {
        if (key.startsWith('f_') && !RESERVED_FILTER_KEYS.has(key.slice(2))) {
          p.delete(key)
        }
      }
      // Add new filter params
      for (const [tagTypeId, tagIds] of Object.entries(state)) {
        if (tagIds.length > 0) {
          p.set(`f_${tagTypeId}`, tagIds.join(','))
        }
      }
    })
  }

  function setIsFiltersVisible(v: boolean): void {
    updateParams((p) => {
      if (v) p.set('filters', '1')
      else p.delete('filters')
    })
  }

  function setIsTagsVisible(v: boolean): void {
    updateParams((p) => {
      if (v) p.set('tags', '1')
      else p.delete('tags')
    })
  }

  function toggleVendorId(vendorId: string): void {
    updateParams((p) => {
      const current = (p.get('f_vendor') ?? '').split(',').filter(Boolean)
      const next = current.includes(vendorId)
        ? current.filter((id) => id !== vendorId)
        : [...current, vendorId]
      if (next.length > 0) p.set('f_vendor', next.join(','))
      else p.delete('f_vendor')
    })
  }

  function toggleRecipeId(recipeId: string): void {
    updateParams((p) => {
      const current = (p.get('f_recipe') ?? '').split(',').filter(Boolean)
      const next = current.includes(recipeId)
        ? current.filter((id) => id !== recipeId)
        : [...current, recipeId]
      if (next.length > 0) p.set('f_recipe', next.join(','))
      else p.delete('f_recipe')
    })
  }

  function setConsumableFilter(filter: ConsumableFilter): void {
    updateParams((p) => {
      if (filter === 'consumable') p.set('f_consumable', 'yes')
      else if (filter === 'notConsumable') p.set('f_consumable', 'no')
      else p.delete('f_consumable')
    })
  }

  function setTrackingUnitFilter(filter: TrackingUnitFilter): void {
    updateParams((p) => {
      const value = trackingUnitParam(filter)
      if (value === null) p.delete('f_unit')
      else p.set('f_unit', value)
    })
  }

  // A new pick changes the counts, so the level button is let go.
  function toggleEffectPick(pick: EffectAxisPick): void {
    updateParams((p) => {
      const current = parseEffectPicks(p.get('f_effects'))
      const next = current.some((q) => samePick(q, pick))
        ? current.filter((q) => !samePick(q, pick))
        : [...current, pick]
      p.delete('f_strongest')
      if (next.length > 0) p.set('f_effects', effectPicksParam(next))
      else {
        p.delete('f_effects')
        p.delete('f_evidence')
      }
    })
  }

  function setMinEvidence(level: MinEvidenceChoice | undefined): void {
    updateParams((p) => {
      p.delete('f_strongest')
      if (level) p.set('f_evidence', level)
      else p.delete('f_evidence')
    })
  }

  function setStrongestLevel(level: EvidenceLevel | undefined): void {
    updateParams((p) => {
      if (level) p.set('f_strongest', level)
      else p.delete('f_strongest')
    })
  }

  function clearEffectPicks(): void {
    updateParams((p) => {
      p.delete('f_effects')
      p.delete('f_evidence')
      p.delete('f_strongest')
    })
  }

  function clearVendorIds(): void {
    updateParams((p) => p.delete('f_vendor'))
  }

  function clearRecipeIds(): void {
    updateParams((p) => p.delete('f_recipe'))
  }

  // Clears all filters (tags, vendors, recipes, consumable, unit, effects) in a single atomic URL update
  function clearAllFilters(): void {
    updateParams((p) => {
      for (const key of [...p.keys()]) {
        if (key.startsWith('f_')) {
          p.delete(key)
        }
      }
    })
  }

  return {
    search,
    filterState,
    selectedVendorIds,
    selectedRecipeIds,
    consumableFilter,
    trackingUnitFilter,
    effectPicks,
    minEvidence,
    strongestLevel,
    isFiltersVisible,
    isTagsVisible,
    setSearch,
    setFilterState,
    setIsFiltersVisible,
    setIsTagsVisible,
    toggleVendorId,
    toggleRecipeId,
    setConsumableFilter,
    setTrackingUnitFilter,
    toggleEffectPick,
    setMinEvidence,
    setStrongestLevel,
    clearEffectPicks,
    clearVendorIds,
    clearRecipeIds,
    clearAllFilters,
  }
}
