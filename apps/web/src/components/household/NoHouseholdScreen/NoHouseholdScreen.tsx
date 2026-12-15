import { useClerk } from '@clerk/react'
import { Database, Home, LogOut, Plus } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { switchToHousehold } from '@/apollo/householdGuard'
import { OfflineWriteError } from '@/apollo/offlineWriteLink'
import { clearCache } from '@/apollo/persistence'
import {
  type FormLock,
  FormLockProvider,
  useFormLock,
} from '@/components/shared/FormLock'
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
  HOUSEHOLD_NAME_MAX_LENGTH,
  useCreateHousehold,
} from '@/hooks/useHousehold'
import { DATA_MODE_STORAGE_KEY } from '@/lib/dataMode'
import { hasGraphQLErrorCode } from '@/lib/graphqlErrorCode'

/**
 * What a cloud page shows to a person who is in NO household (households
 * H5b, task G.8). That happens after they left their household or were
 * removed from it. A brand-new person never sees it: their first request
 * makes a household for them.
 *
 * `NoHouseholdGate` decides when to show it. The gate covers `/settings`
 * too, so on a phone this screen is the only place a person can act. It
 * offers three actions (owner decision O19):
 *
 * 1. **Create a household** (owner decision O16-A). The main action.
 * 2. **Switch to offline mode.** The same as the Switch in `DataModeCard`
 *    with "Start Fresh": the Clerk session stays alive, so a person who
 *    switches back to cloud later does not sign in again, and lands here
 *    again, with Create. No copy step (a person with no household has no
 *    cloud data to copy) and no confirm (nothing is lost).
 * 3. **Sign in to another account.** The same as Sign Out in `DataModeCard`
 *    without "switch to offline": `clearCache()` first (a shared device must
 *    not keep this account's cached cloud data), then Clerk's `signOut()`,
 *    and the mode stays cloud. The auth guard in `__root.tsx` then loads
 *    `/sign-in`. **Not shown in the E2E build**: it has no `ClerkProvider`,
 *    and `useClerk()` throws without one (the same split as
 *    `CloudModeSectionWithClerk` in `DataModeCard`). So E2E cannot press it;
 *    the unit tests carry it.
 *
 * The other way back in is an invite link, which the gate does not cover.
 *
 * After a create the device moves to the new household and lands on the
 * pantry (`switchToHousehold(id, { to: '/' })`). The server sends this tab
 * no live event for its own change, so the screen does it itself.
 */
export function NoHouseholdScreen() {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const localHintId = useId()
  // The screen's lock while "Sign in to another account" runs: the other two
  // buttons are off too (design guide, *Patterns › Forms*, *While a save
  // runs*). It stays on after a sign-out that worked: the page then moves
  // to /sign-in, and a second press must not send a second sign-out.
  const lock = useFormLock()
  const [signedOut, setSignedOut] = useState(false)
  const screenLock = { ...lock, locked: lock.locked || signedOut }
  // The person was on another page a moment ago. Move focus to the heading,
  // so a screen reader reads where they are now.
  const headingRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    headingRef.current?.focus()
  }, [])

  return (
    <FormLockProvider lock={screenLock}>
      <div className="flex flex-col items-center gap-4 px-4 py-12 text-center">
        <Home aria-hidden="true" className="size-8 text-foreground-muted" />
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="text-xl font-semibold outline-none"
        >
          {t('noHousehold.title')}
        </h1>
        <Button onClick={() => setOpen(true)}>
          <Plus />
          {t('noHousehold.create')}
        </Button>
        <div className="flex flex-col items-center gap-1">
          <Button
            variant="neutral-outline"
            aria-describedby={localHintId}
            onClick={switchToLocalMode}
          >
            <Database />
            {t('noHousehold.useLocalMode')}
          </Button>
          <p id={localHintId} className="text-sm text-foreground-muted">
            {t('noHousehold.useLocalModeHint')}
          </p>
        </div>
        {/* Read at render, not at module scope, so a test can stub it */}
        {!import.meta.env.VITE_E2E_TEST_USER_ID && (
          <SignInToAnotherAccount
            lock={screenLock}
            onSignedOut={() => setSignedOut(true)}
          />
        )}
        {open && <CreateHouseholdDialog onClose={() => setOpen(false)} />}
      </div>
    </FormLockProvider>
  )
}

/**
 * Local mode, then a page load. The order matters: the provider reads the
 * stored mode once, when the page loads. No `ClerkProvider` is needed, so it
 * works in the E2E build too.
 */
function switchToLocalMode() {
  localStorage.setItem(DATA_MODE_STORAGE_KEY, 'local')
  window.location.reload()
}

/**
 * "Sign in to another account": clear the cache, then sign out. Real build
 * only (it calls `useClerk()`). A ghost button: on a 390px phone three
 * outlined buttons stacked one under another look equally important, and
 * this one is the least used of the three.
 */
function SignInToAnotherAccount({
  lock,
  onSignedOut,
}: {
  lock: FormLock
  onSignedOut: () => void
}) {
  const { t } = useTranslation()
  const clerk = useClerk()

  // A second press while the lock runs is refused. The body catches a
  // refusal itself, so `run` never rejects.
  function handleClick() {
    void lock.run(async () => {
      try {
        // First, so a failed clear never leaves a signed-out device that
        // still holds this account's data.
        await clearCache()
        await clerk.signOut()
        onSignedOut()
      } catch (err) {
        console.error('Could not sign out', err)
        toast.error(t('noHousehold.signOutError'))
      }
    })
  }

  return (
    <Button
      variant="neutral-ghost"
      onClick={handleClick}
      isLoading={lock.locked}
    >
      <LogOut />
      {t('noHousehold.signInToAnotherAccount')}
    </Button>
  )
}

function CreateHouseholdDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const { create } = useCreateHousehold()
  const [name, setName] = useState('')
  // A refusal of the name by the server. Typing clears it.
  const [serverRefused, setServerRefused] = useState(false)
  // The form lock: from the press of Create until the create settles, the
  // name is read only, Cancel, the close button and Escape do nothing
  // (design guide, *Patterns › Forms*, *While a save runs*).
  const lock = useFormLock()
  // Kept on after a create that worked, until the page changes: the device
  // loads the pantry, so the button must not be pressed again.
  const [leaving, setLeaving] = useState(false)
  const busy = lock.locked || leaving
  const dialogLock = { ...lock, locked: busy }
  const inputId = useId()
  const errorId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  // After the server refuses the name, put the focus on the field, so the
  // person can fix it.
  useEffect(() => {
    if (serverRefused) inputRef.current?.focus()
  }, [serverRefused])

  // The name is optional: an empty field means "the default name". Only a
  // name that is too long is refused here. The server checks it again.
  const tooLong = name.trim().length > HOUSEHOLD_NAME_MAX_LENGTH
  const nameError =
    tooLong || serverRefused
      ? t('settings.household.name.invalidError', {
          max: HOUSEHOLD_NAME_MAX_LENGTH,
        })
      : undefined

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (tooLong || leaving) return
    // A second press or Enter while the lock runs is refused. The body
    // catches a refusal itself, so `run` never rejects.
    void lock.run(createAndGo)
  }

  async function createAndGo() {
    let householdId: string
    try {
      householdId = await create(name)
    } catch (err) {
      // Offline, `offlineWriteLink` has already shown its own toast.
      if (err instanceof OfflineWriteError) return
      if (hasGraphQLErrorCode(err, 'BAD_USER_INPUT')) setServerRefused(true)
      else toast.error(t('noHousehold.error'))
      return
    }
    setLeaving(true)
    try {
      await switchToHousehold(householdId, { to: '/' })
    } catch (err) {
      // The cache could not be cleared. Go to the pantry anyway: the stored
      // household id was removed when this screen showed, so the next load
      // starts from the server's answer.
      console.error('Could not clear the data of the old household', err)
      window.location.replace('/')
    }
  }

  return (
    <FormLockProvider lock={dialogLock}>
      <Dialog open onOpenChange={(next) => !next && !busy && onClose()}>
        <DialogContent>
          <form onSubmit={handleSubmit}>
            <DialogHeader>
              <DialogTitle>{t('noHousehold.create')}</DialogTitle>
            </DialogHeader>
            <DialogMain>
              <div className="space-y-2 text-left">
                <Label htmlFor={inputId}>{t('noHousehold.nameLabel')}</Label>
                <Input
                  ref={inputRef}
                  id={inputId}
                  value={name}
                  autoFocus
                  maxLength={HOUSEHOLD_NAME_MAX_LENGTH}
                  aria-invalid={nameError ? true : undefined}
                  aria-describedby={errorId}
                  // The red border of `Input`'s `error` state. Not the `error`
                  // prop itself: it also prints the message in a plain `<p>`,
                  // which a screen reader does not announce, and the message
                  // would then show twice.
                  className={
                    nameError
                      ? 'border-importance-destructive-foreground'
                      : undefined
                  }
                  onChange={(e) => {
                    setName(e.target.value)
                    setServerRefused(false)
                  }}
                />
                {/* The hint is the dialog's description, so Radix can link it
                  (`aria-describedby` on the dialog). */}
                <DialogDescription>
                  {t('noHousehold.nameHint')}
                </DialogDescription>
                {/* An `<output>` has the role `status`. It stays mounted, empty
                  when there is no error: a live region that appears already
                  filled may not be read. */}
                <output
                  id={errorId}
                  className="block text-sm text-importance-destructive-foreground"
                >
                  {nameError}
                </output>
              </div>
            </DialogMain>
            <DialogFooter>
              <Button type="button" variant="neutral-outline" onClick={onClose}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" disabled={tooLong || busy} isLoading={busy}>
                {t('noHousehold.create')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </FormLockProvider>
  )
}
