// The apply dialog for an ITEM template, with the household's tags looked
// up (catalog names, plan task P.3).
//
// A template item names its tags by key. Each is matched to a household tag
// by name (`matchTemplateTags`): a tag whose names equal either template
// name; with several, the one under the template's tag type wins. A
// template tag with no match is listed as "not in this household yet" and
// cannot be applied. TODO(P.4): that is where plan task P.4 hooks in: a
// missing tag gets a checkbox, and Apply opens `CreateTemplateTagsDialog`,
// which creates it (see the "missing" row in `ApplyTemplateDialog` and
// `applyChoices` in `lib/applyTemplate.ts`).
//
// Mount it only while a template is picked: it reads the tag lists, so a
// form that never picks a template never reads them. The dialog opens once
// both lists have loaded, so the default choices see the real tags.
import { type RefObject, useMemo } from 'react'
import { useTags, useTagTypes } from '@/hooks'
import {
  type ApplyCurrent,
  matchTemplateTags,
  type TemplateTagMatch,
} from '@/lib/applyTemplate'
import type { TemplateSuggestion } from '@/lib/templateSuggestions'
import { ApplyTemplateDialog } from './ApplyTemplateDialog'

export interface ApplyItemTemplateDialogProps {
  entry: TemplateSuggestion<'item'>
  current: ApplyCurrent
  /**
   * Apply: the new values, and the template tags with the household tag
   * each matched (so a caller can name the tags it was given)
   */
  onApply: (next: ApplyCurrent, tagMatches: TemplateTagMatch[]) => void
  onCancel: () => void
  /** Where the focus goes when the dialog closes (the name input) */
  returnFocusRef?: RefObject<HTMLElement | null> | undefined
}

export function ApplyItemTemplateDialog({
  entry,
  current,
  onApply,
  onCancel,
  returnFocusRef,
}: ApplyItemTemplateDialogProps) {
  const tags = useTags()
  const tagTypes = useTagTypes()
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
  return (
    <ApplyTemplateDialog
      entry={ready ? entry : null}
      current={current}
      tagMatches={tagMatches}
      onApply={(next) => onApply(next, tagMatches)}
      onCancel={onCancel}
      returnFocusRef={returnFocusRef}
      tagsUnavailable={tagsFailed}
    />
  )
}
