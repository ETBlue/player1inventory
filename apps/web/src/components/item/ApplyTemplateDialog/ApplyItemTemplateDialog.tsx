// The apply dialog for an ITEM template, with the household's tags looked
// up (catalog names, plan tasks P.3 and P.4).
//
// A template item names its tags by key. Each is matched to a household tag
// by name (`matchTemplateTags`): a tag whose names equal either template
// name; with several, the one under the template's tag type wins.
//
// A template tag with no match is listed as "not in this household yet",
// with a checkbox (task P.4; design *Tags that do not exist yet*). When the
// person presses Apply with some of them chosen, a second dialog,
// `CreateTemplateTagsDialog`, opens ON TOP of the apply dialog and lists
// what would be created (the tags, and any parent tag or tag type they
// need; `templateTagPlan`):
//
// - **Create tags**: creates them in order, through `useCreateTagType` and
//   `useCreateTag` (local and cloud), parent before child
//   (`runTemplateTagPlan`). Then `onApply` gets the new values with the
//   created tags added.
// - **Leave them out** (or Escape): `onApply` gets the new values without
//   the missing tags. The rest of the choices still apply.
// - **A create fails half way**: the run stops. The tags made before the
//   failure stay in the household (nothing is rolled back, the same as a tag
//   made from the item Tags tab), and the item gets the CHOSEN ones among
//   them. A toast says "Some tags could not be created. The item gets only
//   the tags that were created." (`showSaveError`; a `FORBIDDEN` says the
//   catalog is read only). The rest of the choices still apply.
//
// A household `member` never gets here: the name field offers no template
// list to a member (P.2), and cloud `createTag` needs `manager`.
//
// Mount it only while a template is picked: it reads the tag lists, so a
// form that never picks a template never reads them. The dialog opens once
// both lists have loaded, so the default choices see the real tags.
import { type RefObject, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CreateTemplateTagsDialog } from '@/components/item/CreateTemplateTagsDialog'
import { useCreateTag, useCreateTagType, useTags, useTagTypes } from '@/hooks'
import {
  type ApplyCurrent,
  matchTemplateTags,
  type TagRow,
  type TemplateTagMatch,
} from '@/lib/applyTemplate'
import { showSaveError } from '@/lib/saveError'
import type { TemplateSuggestion } from '@/lib/templateSuggestions'
import {
  runTemplateTagPlan,
  type TemplateTagPlan,
  templateTagPlan,
} from '@/lib/templateTagCreate'
import { ApplyTemplateDialog } from './ApplyTemplateDialog'

export interface ApplyItemTemplateDialogProps {
  entry: TemplateSuggestion<'item'>
  current: ApplyCurrent
  /**
   * Apply: the new values, and the template tags with the household tag
   * each matched (so a caller can name the tags it was given). A tag
   * created from the template has its new id here.
   */
  onApply: (next: ApplyCurrent, tagMatches: TemplateTagMatch[]) => void
  onCancel: () => void
  /** Where the focus goes when the dialog closes (the name input) */
  returnFocusRef?: RefObject<HTMLElement | null> | undefined
}

// Apply was pressed with missing tags chosen: what to apply, and what to
// create first
interface PendingCreate {
  next: ApplyCurrent
  missing: TagRow[]
  plan: TemplateTagPlan
}

export function ApplyItemTemplateDialog({
  entry,
  current,
  onApply,
  onCancel,
  returnFocusRef,
}: ApplyItemTemplateDialogProps) {
  const { t } = useTranslation()
  const tags = useTags()
  const tagTypes = useTagTypes()
  const createTag = useCreateTag()
  const createTagType = useCreateTagType()
  const ready = !tags.isLoading && !tagTypes.isLoading
  // A list that failed: no tag is offered (an empty list would wrongly say
  // every tag is "not in this household yet")
  const tagsFailed = tags.isError || tagTypes.isError
  const tagMatches = useMemo(
    () =>
      tagsFailed
        ? []
        : matchTemplateTags(
            entry.template.tagKeys,
            tags.data ?? [],
            tagTypes.data ?? [],
          ),
    [entry, tags.data, tagTypes.data, tagsFailed],
  )

  // A new pick starts with no second dialog: the caller mounts this
  // component only while a template is picked (`NewItemDialog` unmounts it
  // on Apply and Cancel), so each pick starts with fresh state.
  const [pending, setPending] = useState<PendingCreate | null>(null)
  const [creating, setCreating] = useState(false)
  // A run is in flight. A ref, not the `creating` state: two presses before
  // React renders again both read the same `creating` value, so only a ref
  // stops the second run.
  const running = useRef(false)

  const handleApply = (next: ApplyCurrent, missing: TagRow[]) => {
    if (missing.length === 0) {
      onApply(next, tagMatches)
      return
    }
    setPending({
      next,
      missing,
      plan: templateTagPlan(
        missing.map((row) => row.key),
        tags.data ?? [],
        tagTypes.data ?? [],
      ),
    })
  }

  // Leave the missing tags out, apply the rest
  const leaveOut = () => {
    if (!pending) return
    setPending(null)
    onApply(pending.next, tagMatches)
  }

  const create = async () => {
    if (!pending || running.current) return
    running.current = true
    setCreating(true)
    const result = await runTemplateTagPlan(pending.plan, {
      createTagType: (input) => createTagType.mutateAsync(input),
      createTag: (input) => createTag.mutateAsync(input),
    })
    if (result.error !== undefined) {
      showSaveError(result.error, {
        catalog: true,
        message: t('common.templateTags.createFailed'),
      })
    }
    // The chosen tags that were made (all of them, unless a create failed)
    const made = pending.missing.flatMap((row) => {
      const id = result.made.tags[row.key]
      return id === undefined ? [] : [{ ...row, tagId: id }]
    })
    const next: ApplyCurrent = {
      ...pending.next,
      tagIds: [
        ...new Set([
          ...(pending.next.tagIds ?? []),
          ...made.map((row) => row.tagId),
        ]),
      ],
    }
    const matches = tagMatches.map(
      (match) => made.find((row) => row.key === match.key) ?? match,
    )
    running.current = false
    setCreating(false)
    setPending(null)
    onApply(next, matches)
  }

  return (
    <>
      <ApplyTemplateDialog
        entry={ready ? entry : null}
        current={current}
        tagMatches={tagMatches}
        onApply={handleApply}
        onCancel={onCancel}
        returnFocusRef={returnFocusRef}
        tagsUnavailable={tagsFailed}
      />
      <CreateTemplateTagsDialog
        plan={pending?.plan ?? null}
        pending={creating}
        onConfirm={create}
        onCancel={leaveOut}
        returnFocusRef={returnFocusRef}
      />
    </>
  )
}
