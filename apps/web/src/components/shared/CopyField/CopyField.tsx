import { Copy, Eye, EyeOff } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { copyText } from '@/lib/copyText'

export interface CopyFieldProps {
  /** The visible label above the field. */
  label: string
  /** The real text. Copy always copies this, also while the field is hidden. */
  value: string
  /**
   * What the field shows while it is hidden. Pass it for a secret: the row
   * then has a Show toggle and starts hidden. Leave it out for a value that
   * is not a secret (no toggle).
   */
  maskedValue?: string | undefined
  /** The name of the Copy icon button, for example "Copy token". */
  copyLabel: string
  /** The name of the Show toggle, for example "Show token". Needed with `maskedValue`. */
  showLabel?: string | undefined
  /** A help line under the row. The field names it in `aria-describedby`. */
  description?: string | undefined
  /** The status line under the row (an `<output>`): "Token copied." or empty. */
  status?: string | undefined
  /** Called after each copy, with `true` when it was copied. */
  onCopied?: (ok: boolean) => void
}

/**
 * A read-only value with its icon buttons joined to its right edge: Show
 * (only for a secret) and Copy. What the person sees and why: design guide,
 * *Components › Dialog*, *A copy field*.
 *
 * Code notes:
 * - The field shows `maskedValue` while hidden, so the real text is not in
 *   the DOM. It is a plain text input, not `type="password"`.
 * - Copy copies `value` through `copyText` with `within` (the row), never
 *   from the field: a hidden field holds dots. The row is inside the dialog,
 *   so the fallback text area gets the focus there.
 * - When copying fails, the row is shown (the real text) and its text is
 *   selected, so the person can copy it by hand.
 * - It holds its own hidden state, and starts hidden on every mount. Mount
 *   the dialog only while it is open.
 */
export function CopyField({
  label,
  value,
  maskedValue,
  copyLabel,
  showLabel,
  description,
  status,
  onCopied,
}: CopyFieldProps) {
  const id = useId()
  const descriptionId = useId()
  const fieldRef = useRef<HTMLInputElement>(null)
  const rowRef = useRef<HTMLDivElement>(null)
  const secret = maskedValue !== undefined
  const [hidden, setHidden] = useState(secret)
  const shown = secret && hidden ? maskedValue : value

  async function handleCopy() {
    const ok = await copyText(value, { within: rowRef.current })
    if (!ok) {
      // Show the real text first, then select it for a copy by hand.
      flushSync(() => setHidden(false))
      fieldRef.current?.focus()
      fieldRef.current?.select()
    }
    onCopied?.(ok)
  }

  // Joined: the field loses its right corners, each button overlaps the
  // border before it by 1 px, and the last one keeps the right corners. A
  // focused part comes to the front, so its focus ring is not cut.
  const joined = 'relative -ml-px shrink-0 focus-visible:z-10'

  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div ref={rowRef} data-copy-row className="flex">
        <div className="min-w-0 flex-1">
          <Input
            id={id}
            ref={fieldRef}
            readOnly
            value={shown}
            spellCheck={false}
            autoComplete="off"
            aria-describedby={description ? descriptionId : undefined}
            className="relative rounded-r-none font-mono text-xs focus-visible:z-10"
            onFocus={(e) => e.currentTarget.select()}
          />
        </div>
        {secret && (
          <Button
            type="button"
            variant="neutral-outline"
            size="icon"
            className={`${joined} rounded-none`}
            aria-label={showLabel}
            aria-pressed={!hidden}
            title={showLabel}
            onClick={() => setHidden((h) => !h)}
          >
            {hidden ? <Eye /> : <EyeOff />}
          </Button>
        )}
        <Button
          type="button"
          variant="neutral-outline"
          size="icon"
          className={`${joined} rounded-l-none`}
          aria-label={copyLabel}
          title={copyLabel}
          onClick={handleCopy}
        >
          <Copy />
        </Button>
      </div>
      {description && (
        <p id={descriptionId} className="text-sm text-foreground-muted">
          {description}
        </p>
      )}
      {/* An `<output>` has the role `status`, so it is announced. */}
      <output className="block text-sm empty:hidden">{status}</output>
    </div>
  )
}
