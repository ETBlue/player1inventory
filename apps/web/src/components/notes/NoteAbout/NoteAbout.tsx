import { useId, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LinkList } from '@/components/shared/LinkList'
import { Button } from '@/components/ui/button'
import { hasAboutContent, type NoteAboutContent } from '@/lib/noteAbout'
import { cn } from '@/lib/utils'

export interface NoteAboutProps {
  about: NoteAboutContent | undefined
}

/**
 * What the household wrote about the place of one note card (notes
 * descriptions design, P1 to P6; plan PR B, task B.2): the place's
 * description, with a small muted label "Description" so nobody takes it for
 * the note, and for a vendor its links (`LinkList`).
 *
 * - Nothing at all when there is no description and no link (P5).
 * - A long description is folded at 3 lines (`line-clamp-3`). **Show more** /
 *   **Show less** shows only when the text really is longer than 3 lines: the
 *   text is measured after layout (`scrollHeight > clientHeight`). jsdom
 *   measures 0, so tests mock the two values.
 * - The label is text, not a heading, so the panel's heading order stays the
 *   same. The text keeps its line breaks and is shown as written (no
 *   `capitalize`).
 */
export function NoteAbout({ about }: NoteAboutProps) {
  const { t } = useTranslation()
  const textId = useId()
  const textRef = useRef<HTMLParagraphElement>(null)
  const [expanded, setExpanded] = useState(false)
  const [overflows, setOverflows] = useState(false)
  const description = about?.description?.trim() ? about.description : null

  useLayoutEffect(() => {
    const el = textRef.current
    // While open, the text is not clamped, so it cannot be measured: keep
    // the button (Show less) as it is
    // A new text is measured again (`description` is read, so Biome keeps it
    // in the dependencies)
    if (!el || expanded || description === null) return
    const measure = () => setOverflows(el.scrollHeight > el.clientHeight)
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [expanded, description])

  if (!about || !hasAboutContent(about)) return null

  return (
    <div className="space-y-2" data-note-about>
      {description !== null && (
        <div>
          <p className="text-xs text-foreground-muted">
            {t('notes.about.description')}
          </p>
          <p
            ref={textRef}
            id={textId}
            className={cn(
              'whitespace-pre-wrap break-words text-sm',
              !expanded && 'line-clamp-3',
            )}
            data-note-description
          >
            {description}
          </p>
          {(overflows || expanded) && (
            <Button
              type="button"
              variant="neutral-link"
              size="xs"
              className="px-0"
              aria-expanded={expanded}
              aria-controls={textId}
              onClick={() => setExpanded((open) => !open)}
            >
              {expanded ? t('notes.about.showLess') : t('notes.about.showMore')}
            </Button>
          )}
        </div>
      )}
      {about.links && about.links.length > 0 && (
        <LinkList links={about.links} name={about.placeName} />
      )}
    </div>
  )
}
