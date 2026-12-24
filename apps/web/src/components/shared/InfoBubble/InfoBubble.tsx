import { Info } from 'lucide-react'
import { type ReactNode, useRef, useState } from 'react'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { cn } from '@/lib/utils'

interface InfoBubbleProps {
  /** The button's accessible name, for example "About the Both ways section". */
  label: string
  children: ReactNode
  className?: string
}

/**
 * An info icon that opens a small bubble with an explaining text (design
 * guide `patterns/nutrients-and-effects.mdx`, *Info bubbles*). It opens on
 * a mouse hover AND on a tap, a click or Enter / Space: a phone has no
 * hover, and a keyboard user needs the button. Escape or a click outside
 * closes it. The text is a real popover, not a `title`, so a screen reader
 * reads it when it opens.
 */
export function InfoBubble({ label, children, className }: InfoBubbleProps) {
  const [open, setOpen] = useState(false)
  // A hover opens the bubble; leaving the icon and the bubble closes it, but
  // not when a click "pinned" it open.
  const pinned = useRef(false)
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  )
  const hoverOpen = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse') return
    clearTimeout(closeTimer.current)
    setOpen(true)
  }
  const hoverClose = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse' || pinned.current) return
    closeTimer.current = setTimeout(() => setOpen(false), 150)
  }
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (!next) pinned.current = false
        setOpen(next)
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={label}
          data-info-bubble
          className={cn(
            'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-foreground-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2',
            className,
          )}
          onPointerEnter={hoverOpen}
          onPointerLeave={hoverClose}
          onClick={(e) => {
            // The bubble may sit inside a card link
            e.stopPropagation()
            e.preventDefault()
            pinned.current = !open || !pinned.current
            setOpen(pinned.current || !open)
          }}
        >
          <Info aria-hidden="true" className="h-4 w-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        aria-label={label}
        className="w-80 max-w-[90vw] p-3 text-sm space-y-2"
        onPointerEnter={hoverOpen}
        onPointerLeave={hoverClose}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </PopoverContent>
    </Popover>
  )
}
