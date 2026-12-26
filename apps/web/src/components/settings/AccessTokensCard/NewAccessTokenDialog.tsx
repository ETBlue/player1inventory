import { ACCESS_TOKEN_NAME_MAX } from '@p1i/types'
import { Copy } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { FormLockProvider, useFormLock } from '@/components/shared/FormLock'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogMain,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { AccessTokenExpiry } from '@/generated/graphql'
import type {
  CreateAccessTokenInput,
  CreatedAccessToken,
} from '@/hooks/useAccessTokens'
import type { HouseholdChoice } from '@/hooks/useMyHouseholds'
import { copyText } from '@/lib/copyText'
import { claudeCodeCommand, mcpEndpointUrl } from '@/lib/mcpEndpoint'
import { showSaveError } from '@/lib/saveError'

const EXPIRY_CHOICES: AccessTokenExpiry[] = [
  'DAYS_30',
  'DAYS_90',
  'YEAR_1',
  'NEVER',
]

export interface NewAccessTokenDialogProps {
  /**
   * Mount the dialog only while it is open. The plain token lives only in
   * this component's state, so closing (Done, Escape, outside click)
   * unmounts it and the token is gone for good.
   */
  onClose: () => void
  /** Every household of the person, names as stored. `undefined` while loading. */
  households: HouseholdChoice[] | undefined
  /**
   * Make the token. Rejects on a refusal: the dialog shows
   * `common.saveFailed` and stays on the form.
   */
  onCreate: (input: CreateAccessTokenInput) => Promise<CreatedAccessToken>
}

/**
 * Make a personal access token (MCP design 9.3).
 *
 * Step 1, the form: name (1 to 60), expiry (90 days first), and the ONE
 * household the token reads. The household select always shows, with one
 * choice too, so the person always sees which household it reads. It starts
 * on the household the person acts in (`isActive`).
 *
 * Step 2, the token, shown ONCE: a read-only field with **Copy** (named
 * "Copy token"; `copyText`) in the same row, the server URL an agent connects
 * to with **Copy** (named "Copy server URL") in its row, the Claude Code command that adds the
 * server (`claudeCodeCommand`) with **Copy command** under it, and **Done**
 * at the right of the footer (design guide, *Components › Dialog*). Each copy
 * button has its own polite status line under its field. Only the status
 * line of the last copy shows, so the person knows which one was copied.
 * Never log the token.
 */
export function NewAccessTokenDialog({
  onClose,
  households,
  onCreate,
}: NewAccessTokenDialogProps) {
  const { t } = useTranslation()
  const [name, setName] = useState('')
  const [expiry, setExpiry] = useState<AccessTokenExpiry>('DAYS_90')
  const [pickedHouseholdId, setPickedHouseholdId] = useState<string | null>(
    null,
  )
  // The form lock: from the press of Create until the create settles, the
  // name, the two choices, Cancel, the close button and Escape are locked
  // (design guide, *Patterns › Forms*, *While a save runs*)
  const lock = useFormLock()
  const [plainToken, setPlainToken] = useState<string | null>(null)
  // What was copied last, and whether it worked.
  const [copyState, setCopyState] = useState<{
    what: 'token' | 'url' | 'command'
    ok: boolean
  } | null>(null)
  const tokenRef = useRef<HTMLInputElement>(null)
  const urlRef = useRef<HTMLInputElement>(null)
  const commandRef = useRef<HTMLTextAreaElement>(null)
  const nameId = useId()
  const expiryId = useId()
  const householdId = useId()
  const householdHelpId = useId()
  const tokenId = useId()
  const urlId = useId()
  const commandId = useId()
  const commandHelpId = useId()
  const serverUrl = mcpEndpointUrl()

  // The person's pick, else the household they act in. The list may arrive
  // after the dialog opens, so this is read at render, not stored once.
  //
  // A pick counts only while the list holds it. Radix `Select` calls
  // `onValueChange('')` when its value is `''` (no list yet, or an empty
  // one) and the options then change. Kept as a pick, that `''` hid the
  // household that arrived and let Create send `householdId: ""`, which the
  // server refuses with FORBIDDEN (bug doc
  // `docs/global/bugs/2026-12-26-bug-new-account-household-list.md`).
  const pickIsListed =
    pickedHouseholdId !== null &&
    (households ?? []).some((h) => h.id === pickedHouseholdId)
  const chosenHouseholdId =
    (pickIsListed ? pickedHouseholdId : null) ??
    households?.find((h) => h.isActive)?.id ??
    households?.[0]?.id ??
    null

  const trimmed = name.trim()
  const canCreate = !lock.locked && trimmed !== '' && chosenHouseholdId !== null

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!canCreate || chosenHouseholdId === null) return
    // A second press or Enter while the lock runs is refused. The body
    // catches a refusal itself, so `run` never rejects.
    void lock.run(async () => {
      try {
        const created = await onCreate({
          name: trimmed,
          expiry,
          householdId: chosenHouseholdId,
        })
        setPlainToken(created.plainToken)
      } catch (err) {
        showSaveError(err)
      }
    })
  }

  async function handleCopy() {
    if (!plainToken) return
    // Copy from the visible field: the dialog keeps focus inside itself
    // (see `copyText`).
    const ok = await copyText(plainToken, { from: tokenRef.current })
    if (!ok) tokenRef.current?.select()
    setCopyState({ what: 'token', ok })
  }

  async function handleCopyUrl() {
    const ok = await copyText(serverUrl, { from: urlRef.current })
    if (!ok) urlRef.current?.select()
    setCopyState({ what: 'url', ok })
  }

  async function handleCopyCommand() {
    if (!plainToken) return
    const command = claudeCodeCommand(serverUrl, plainToken)
    const ok = await copyText(command, { from: commandRef.current })
    if (!ok) commandRef.current?.select()
    setCopyState({ what: 'command', ok })
  }

  return (
    <FormLockProvider lock={lock}>
      <Dialog open onOpenChange={(next) => !next && onClose()}>
        <DialogContent
          aria-describedby={plainToken ? undefined : householdHelpId}
        >
          <DialogHeader>
            <DialogTitle>
              {t('settings.account.tokens.dialog.title')}
            </DialogTitle>
          </DialogHeader>
          {plainToken ? (
            <>
              <DialogMain>
                <div className="space-y-4">
                  <DialogDescription className="font-medium text-foreground-default">
                    {t('settings.account.tokens.dialog.copyNow')}
                  </DialogDescription>
                  <div className="space-y-2">
                    <Label htmlFor={tokenId}>
                      {t('settings.account.tokens.dialog.tokenLabel')}
                    </Label>
                    {/* The field and its Copy button share one row. The field
                      shrinks (`min-w-0`) and the button does not, so the row
                      fits at phone width. */}
                    <div data-copy-row className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <Input
                          id={tokenId}
                          ref={tokenRef}
                          readOnly
                          value={plainToken}
                          className="font-mono text-xs"
                          onFocus={(e) => e.currentTarget.select()}
                        />
                      </div>
                      <Button
                        type="button"
                        variant="neutral-outline"
                        className="shrink-0"
                        // Visible "Copy": the row shows what is copied. The
                        // name says it, so screen readers tell them apart.
                        aria-label={t('settings.account.tokens.dialog.copy')}
                        onClick={handleCopy}
                      >
                        <Copy />
                        {t('common.copy')}
                      </Button>
                    </div>
                    {/* An `<output>` has the role `status`, so it is announced. */}
                    <output className="block text-sm empty:hidden">
                      {copyState?.what === 'token' &&
                        t(
                          copyState.ok
                            ? 'settings.account.tokens.dialog.copied'
                            : 'settings.account.tokens.dialog.copyFailed',
                        )}
                    </output>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor={urlId}>
                      {t('settings.account.tokens.dialog.serverUrl')}
                    </Label>
                    <div data-copy-row className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <Input
                          id={urlId}
                          ref={urlRef}
                          readOnly
                          value={serverUrl}
                          className="font-mono text-xs"
                          onFocus={(e) => e.currentTarget.select()}
                        />
                      </div>
                      <Button
                        type="button"
                        variant="neutral-outline"
                        className="shrink-0"
                        // Visible "Copy": the row shows what is copied. The
                        // name says it, so screen readers tell them apart.
                        aria-label={t(
                          'settings.account.tokens.dialog.copyServerUrl',
                        )}
                        onClick={handleCopyUrl}
                      >
                        <Copy />
                        {t('common.copy')}
                      </Button>
                    </div>
                    <output className="block text-sm empty:hidden">
                      {copyState?.what === 'url' &&
                        t(
                          copyState.ok
                            ? 'settings.account.tokens.dialog.serverUrlCopied'
                            : 'settings.account.tokens.dialog.serverUrlCopyFailed',
                        )}
                    </output>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor={commandId}>
                      {t('settings.account.tokens.dialog.commandLabel')}
                    </Label>
                    {/* A text area, so the long command wraps at phone width.
                      The value is one line: no line break inside it. It
                      grows to fit where the browser supports
                      `field-sizing`; else it has 5 rows. */}
                    <textarea
                      id={commandId}
                      ref={commandRef}
                      readOnly
                      rows={5}
                      value={claudeCodeCommand(serverUrl, plainToken)}
                      aria-describedby={commandHelpId}
                      className="flex w-full resize-none field-sizing-content
                      wrap-anywhere rounded-sm border border-accessory bg-background-surface px-2 py-1
                      font-mono text-xs"
                      onFocus={(e) => e.currentTarget.select()}
                    />
                    <p
                      id={commandHelpId}
                      className="text-sm text-foreground-muted"
                    >
                      {t('settings.account.tokens.dialog.commandHelp')}
                    </p>
                    <Button
                      type="button"
                      variant="neutral-outline"
                      onClick={handleCopyCommand}
                    >
                      <Copy />
                      {t('settings.account.tokens.dialog.copyCommand')}
                    </Button>
                    <output className="block text-sm empty:hidden">
                      {copyState?.what === 'command' &&
                        t(
                          copyState.ok
                            ? 'settings.account.tokens.dialog.commandCopied'
                            : 'settings.account.tokens.dialog.commandCopyFailed',
                        )}
                    </output>
                  </div>
                </div>
              </DialogMain>
              {/* One button that ends the dialog: on the right (design guide,
               *Components › Dialog*). The copy buttons sit by their fields. */}
              <DialogFooter className="justify-end">
                <Button type="button" onClick={onClose}>
                  {t('common.done')}
                </Button>
              </DialogFooter>
            </>
          ) : (
            <form onSubmit={handleSubmit}>
              <DialogMain>
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor={nameId}>{t('common.nameLabel')}</Label>
                    <Input
                      id={nameId}
                      value={name}
                      required
                      maxLength={ACCESS_TOKEN_NAME_MAX}
                      autoComplete="off"
                      onChange={(e) => setName(e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label id={expiryId}>
                      {t('settings.account.tokens.dialog.expiry')}
                    </Label>
                    <Select
                      value={expiry}
                      onValueChange={(v) => setExpiry(v as AccessTokenExpiry)}
                    >
                      <SelectTrigger aria-labelledby={expiryId}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {EXPIRY_CHOICES.map((choice) => (
                          <SelectItem key={choice} value={choice}>
                            {t(
                              `settings.account.tokens.dialog.expiryOptions.${choice}`,
                            )}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label id={householdId}>
                      {t('settings.account.tokens.dialog.household')}
                    </Label>
                    {/* Household names as stored: no `capitalize` (root
                      CLAUDE.md, Name Display Convention). */}
                    <Select
                      value={chosenHouseholdId ?? ''}
                      onValueChange={setPickedHouseholdId}
                      disabled={households === undefined}
                    >
                      <SelectTrigger
                        aria-labelledby={householdId}
                        aria-describedby={householdHelpId}
                      >
                        <SelectValue
                          placeholder={
                            households === undefined
                              ? t('common.loading')
                              : undefined
                          }
                        />
                      </SelectTrigger>
                      <SelectContent>
                        {(households ?? []).map((household) => (
                          <SelectItem key={household.id} value={household.id}>
                            {household.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p
                      id={householdHelpId}
                      className="text-sm text-foreground-muted"
                    >
                      {t('settings.account.tokens.dialog.householdHelp')}
                    </p>
                  </div>
                </div>
              </DialogMain>
              <DialogFooter>
                <Button
                  type="button"
                  variant="neutral-outline"
                  onClick={onClose}
                >
                  {t('common.cancel')}
                </Button>
                <Button
                  type="submit"
                  disabled={!canCreate}
                  isLoading={lock.locked}
                >
                  {t('settings.account.tokens.dialog.create')}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </FormLockProvider>
  )
}
