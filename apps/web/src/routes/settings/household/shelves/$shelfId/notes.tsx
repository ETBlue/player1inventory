import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { NoteDraftGuard } from '@/components/notes/NoteDraftGuard'
import { TargetNotesList } from '@/components/notes/TargetNotesList'
import { useDisplayName } from '@/hooks/useDisplayName'
import { useShelfQuery } from '@/hooks/useShelves'

export const Route = createFileRoute(
  '/settings/household/shelves/$shelfId/notes',
)({
  component: ShelfNotesTab,
})

/**
 * The shelf's Notes tab (notes descriptions plan PR A, task A.4), on every
 * shelf type: the note about this shelf at every location the person has a
 * role at. A note saves on its own, so the tab has no top-bar Save. An unsaved draft asks
 * before the person leaves (`NoteDraftGuard`, gap G4).
 */
function ShelfNotesTab() {
  const displayName = useDisplayName()
  // The locations with an unsaved note draft: leaving the tab asks first
  const [unsaved, setUnsaved] = useState<string[]>([])
  const { shelfId } = Route.useParams()
  const { data: shelf } = useShelfQuery(shelfId)
  if (!shelf) return null
  return (
    <div className="p-4 bg-background-elevated min-h-[100cqh]">
      <div className="max-w-2xl mx-auto">
        <TargetNotesList
          target={{ kind: 'shelf', id: shelfId }}
          name={displayName(shelf)}
          onUnsavedChange={setUnsaved}
        />
        <NoteDraftGuard locations={unsaved} />
      </div>
    </div>
  )
}
