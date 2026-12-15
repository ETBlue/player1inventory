import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import {
  NoteDraftGuard,
  type UnsavedDraftKind,
} from '@/components/notes/NoteDraftGuard'
import { TargetNotesList } from '@/components/notes/TargetNotesList'
import { useDisplayName } from '@/hooks/useDisplayName'
import { useVendors } from '@/hooks/useVendors'

export const Route = createFileRoute('/settings/household/vendors/$id/notes')({
  component: VendorNotesTab,
})

/**
 * The vendor's Notes tab (notes descriptions plan PR A, task A.2): the note
 * about this vendor at every location the person has a role at. A note saves
 * on its own, so the tab has no top-bar Save. An unsaved draft asks
 * before the person leaves (`NoteDraftGuard`, gap G4). The layout shows "not found"
 * for a missing vendor, so this tab renders nothing then.
 */
function VendorNotesTab() {
  const displayName = useDisplayName()
  // The locations with an unsaved draft (a note or a description): leaving
  // the tab asks first
  const [unsaved, setUnsaved] = useState<{
    locations: string[]
    kind: UnsavedDraftKind
  }>({ locations: [], kind: 'notes' })
  const { id } = Route.useParams()
  const { data: vendors = [] } = useVendors()
  const vendor = vendors.find((v) => v.id === id)
  if (!vendor) return null
  return (
    <div className="p-4 bg-background-elevated min-h-[100cqh]">
      <div className="max-w-2xl mx-auto">
        <TargetNotesList
          target={{ kind: 'vendor', id }}
          name={displayName(vendor)}
          onUnsavedChange={(locations, kind) => setUnsaved({ locations, kind })}
        />
        <NoteDraftGuard locations={unsaved.locations} kind={unsaved.kind} />
      </div>
    </div>
  )
}
