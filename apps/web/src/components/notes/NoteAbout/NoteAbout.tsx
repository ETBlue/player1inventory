import { useId, useLayoutEffect, useRef, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { LinkList } from '@/components/shared/LinkList'
import { Button } from '@/components/ui/button'
import { hasAboutContent, type NoteAboutContent } from '@/lib/noteAbout'
import { cn } from '@/lib/utils'
import type { NoteTarget } from '@/types'

export interface NoteAboutProps {
  about: NoteAboutContent | undefined
  /**
   * The kind of place. A shelf or recipe name is capitalized in the heading,
   * a location or vendor name is shown as stored (root `CLAUDE.md`, *Name
   * Display Convention*).
   */
  kind: NoteTarget['kind']
  /**
   * Fold a long description at 3 lines, with Show more. Default `true` (the
   * notes panel). The Settings Notes tab passes `false`: there the person
   * came to work on the place, so the whole text shows (design guide,
   * *Notes › The Notes tab in Settings*).
   */
  fold?: boolean
}

/**
 * Whether the clamped text hides a line. A browser rounds `scrollHeight` and
 * `clientHeight` apart: Safari at a page zoom of 110 % measures one line as
 * 20 and 19. So a text counts as longer only when MORE than half a line is
 * hidden. jsdom has no line height (`NaN`): then 1 px is the slack.
 */
function hidesALine(el: HTMLElement): boolean {
  const lineHeight = Number.parseFloat(window.getComputedStyle(el).lineHeight)
  const slack = Number.isFinite(lineHeight) ? lineHeight / 2 : 1
  return el.scrollHeight - el.clientHeight > slack
}

/**
 * What the household wrote about one place of the notes panel (notes
 * descriptions design P1 to P6, and the owner's order of 2026-12-12): a
 * heading "About Costco", the place's description, and for a vendor
 * its links (`LinkList`). A cart brings its own whole heading
 * (`about.heading`, `cartAboutOf`). The panel lists these blocks AFTER all the notes,
 * under one separator, so a description is never taken for a note.
 *
 * - Nothing at all when there is no description and no link (P5).
 * - A long description is folded at 3 lines (`line-clamp-3`). **Show more** /
 *   **Show less** shows only when the text really is longer than 3 lines: the
 *   text is measured after layout (`hidesALine`: more than half a line
 *   hidden). jsdom measures 0, so tests mock the two values.
 * - `fold={false}` (the Settings Notes tab): never folded, no button.
 * - The text keeps its line breaks and is shown as written.
 */
export function NoteAbout({ about, kind, fold = true }: NoteAboutProps) {
  const { t } = useTranslation()
  const headingId = useId()
  const textId = useId()
  const textRef = useRef<HTMLParagraphElement>(null)
  const [expanded, setExpanded] = useState(false)
  const [overflows, setOverflows] = useState(false)
  const description = about?.description?.trim() ? about.description : null

  useLayoutEffect(() => {
    const el = textRef.current
    // While open, the text is not clamped, so it cannot be measured: keep
    // the button (Show less) as it is. A new text is measured again
    // (`description` is read, so Biome keeps it in the dependencies)
    // Not folded (Settings): nothing to measure, no button
    if (!el || !fold || expanded || description === null) return
    const measure = () => setOverflows(hidesALine(el))
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [fold, expanded, description])

  if (!about || !hasAboutContent(about)) return null

  return (
    <section
      aria-labelledby={headingId}
      className="space-y-1"
      data-note-about={kind}
    >
      <h3 id={headingId} className="text-sm font-medium">
        {about.heading ?? (
          <Trans
            i18nKey="notes.about.heading"
            values={{ name: about.placeName }}
            components={{
              name: (
                <span
                  className={
                    kind === 'shelf' || kind === 'recipe'
                      ? 'capitalize'
                      : undefined
                  }
                />
              ),
            }}
          />
        )}
      </h3>
      {description !== null && (
        <div>
          <p
            ref={textRef}
            id={textId}
            className={cn(
              'whitespace-pre-wrap break-words text-sm',
              fold && !expanded && 'line-clamp-3',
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
    </section>
  )
}
