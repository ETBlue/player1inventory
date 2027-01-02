import { ACCESS_TOKEN_NAME_MAX } from '@p1i/types'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CopyField } from '@/components/shared/CopyField'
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
import {
  claudeCodeCommand,
  mcpEndpointUrl,
  TOKEN_MASK,
} from '@/lib/mcpEndpoint'
import { showSaveError } from '@/lib/saveError'

type CopyWhat = 'token' | 'url' | 'command'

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
 * Step 2, the token, shown ONCE, in three `CopyField` rows: the token
 * (hidden, with Show and Copy), the server URL an agent connects to (Copy
 * only), and the Claude Code command that adds the server
 * (`claudeCodeCommand`; hidden with only its token part as dots, with its
 * own Show and Copy). **Done** is at the right of the footer (design guide,
 * *Components › Dialog*). Each row has its own polite status line. Only the
 * status line of the last copy shows, so the person knows which one was
 * copied. Never log the token.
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
    what: CopyWhat
    ok: boolean
  } | null>(null)
  const nameId = useId()
  const expiryId = useId()
  const householdId = useId()
  const householdHelpId = useId()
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

  // The status line of a copy field: only the row copied last speaks.
  const STATUS_KEYS = {
    token: ['copied', 'copyFailed'],
    url: ['serverUrlCopied', 'serverUrlCopyFailed'],
    command: ['commandCopied', 'commandCopyFailed'],
  } as const
  function statusOf(what: CopyWhat): string | undefined {
    if (copyState?.what !== what) return undefined
    const [okKey, failKey] = STATUS_KEYS[what]
    return t(`settings.account.tokens.dialog.${copyState.ok ? okKey : failKey}`)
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
                  {/* Three copy fields (design guide, *Components ›
                    Dialog*, *A copy field*). The token and the command start
                    hidden: the dialog mounts only while open. */}
                  <CopyField
                    label={t('settings.account.tokens.dialog.tokenLabel')}
                    value={plainToken}
                    maskedValue={TOKEN_MASK}
                    copyLabel={t('settings.account.tokens.dialog.copy')}
                    showLabel={t('settings.account.tokens.dialog.showToken')}
                    status={statusOf('token')}
                    onCopied={(ok) => setCopyState({ what: 'token', ok })}
                  />
                  <CopyField
                    label={t('settings.account.tokens.dialog.serverUrl')}
                    value={serverUrl}
                    copyLabel={t(
                      'settings.account.tokens.dialog.copyServerUrl',
                    )}
                    status={statusOf('url')}
                    onCopied={(ok) => setCopyState({ what: 'url', ok })}
                  />
                  <CopyField
                    label={t('settings.account.tokens.dialog.commandLabel')}
                    value={claudeCodeCommand(serverUrl, plainToken)}
                    maskedValue={claudeCodeCommand(serverUrl, TOKEN_MASK)}
                    copyLabel={t('settings.account.tokens.dialog.copyCommand')}
                    showLabel={t('settings.account.tokens.dialog.showCommand')}
                    description={t(
                      'settings.account.tokens.dialog.commandHelp',
                    )}
                    status={statusOf('command')}
                    onCopied={(ok) => setCopyState({ what: 'command', ok })}
                  />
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
