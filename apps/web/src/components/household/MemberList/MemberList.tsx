import { Link } from '@tanstack/react-router'
import { LogOut, UserMinus } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { DeleteButton } from '@/components/shared/DeleteButton'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Card, CardTitle } from '@/components/ui/card'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { HouseholdRole } from '@/generated/graphql'

/** One row of `householdMembers`. */
export interface MemberRow {
  userId: string
  displayName: string
  role: HouseholdRole
  isMe: boolean
  /**
   * The person holds a role on at least one location of this household
   * (`HouseholdPerson.hasLocationRole`, households H5c decision T40). Only
   * `false` shows the "No location roles" mark; `undefined` shows nothing.
   */
  hasLocationRole?: boolean
  /**
   * The person's e-mail address, shown read only under the name to every
   * household role (since 2026-12-09). Left out when the account has none,
   * or when the server cannot send it (a server from before 2026-12-09).
   */
  email?: string | undefined
}

/**
 * What the caller may do on one row (households H5b, task G.9; design,
 * *Household roles*). The server checks every one of these again; this only
 * hides a button that would be refused.
 *
 * | Caller | Role control | Remove | Leave | Transfer ownership |
 * |---|---|---|---|---|
 * | owner | on every row but the owner's | every row but their own | never (the owner cannot leave) | every row but their own (households H6b task K.7) |
 * | manager | never | only on `member` rows | on their own row | never |
 * | member | never | never | on their own row | never |
 *
 * `callerRole` is `undefined` while the role loads: then nothing is offered.
 * The list also hides Transfer while an offer is pending (one at a time):
 * that is the `pendingTransfer` prop, not this table.
 */
export function memberActions(
  callerRole: HouseholdRole | undefined,
  person: MemberRow,
): {
  canSetRole: boolean
  canRemove: boolean
  canLeave: boolean
  canTransfer: boolean
} {
  const canLeave =
    callerRole !== undefined && person.isMe && person.role !== 'owner'
  const none = { canSetRole: false, canRemove: false, canTransfer: false }
  if (person.isMe) return { ...none, canLeave }
  if (callerRole === 'owner') {
    const notOwner = person.role !== 'owner'
    return {
      canSetRole: notOwner,
      canRemove: notOwner,
      canLeave,
      canTransfer: notOwner,
    }
  }
  if (callerRole === 'manager') {
    return { ...none, canRemove: person.role === 'member', canLeave }
  }
  return { ...none, canLeave }
}

/** The open transfer offer of the household (`GetHousehold.pendingTransfer`). */
export interface PendingTransfer {
  toUserId: string
  toName: string
}

export interface MemberListProps {
  members: MemberRow[]
  /** The caller's household role, or `undefined` while it loads. */
  callerRole: HouseholdRole | undefined
  /** Owner only: `member` <-> `manager`. Must not reject. */
  onSetRole: (person: MemberRow, role: HouseholdRole) => void
  /** Must not reject: it reports its own error. */
  onRemove: (person: MemberRow) => Promise<void>
  /** Must not reject: it reports its own error. */
  onLeave: () => Promise<void>
  /**
   * A leave is running. The caller's Leave button is replaced by a
   * "Leaving…" status, so it cannot be confirmed twice (review of G.9).
   */
  leaving?: boolean
  /** People whose removal is running: their Remove is replaced the same way. */
  removingUserIds?: ReadonlySet<string>
  /**
   * Every row with `hasLocationRole: false` says "No location roles", to
   * every caller (design guide, *Read only, never hidden*, 2026-12-09; until
   * then a member saw no mark). With this on, the mark also has a "Give a
   * location role" link (to Settings › Locations; households H5c, task H.6,
   * owner decision O28-A). The page passes `usePermissions().canManageMembers`:
   * an owner or manager may give a location role, a member may not. Default
   * `false`. With it on, the list needs the router in context.
   */
  canGiveLocationRole?: boolean
  /** The household's name, for the transfer confirm. `undefined` while it loads. */
  householdName?: string | undefined
  /**
   * Owner only: offer the household to this person (households H6b task
   * K.7). Asks first. Must not reject: it reports its own error. Without it
   * no row shows Transfer ownership.
   */
  onTransfer?: (person: MemberRow) => Promise<void>
  /** Owner only: take the pending offer back. Must not reject. */
  onCancelTransfer?: () => Promise<void>
  /**
   * The open transfer offer. Its row says "Waiting for {name} to accept"
   * with Cancel, and no row shows Transfer ownership: one offer at a time.
   * When the person is not in the list, the same line shows under it.
   */
  pendingTransfer?: PendingTransfer | null
  /** An offer or a cancel is running: Transfer and Cancel are off. */
  transferBusy?: boolean
  /**
   * The caller is the last live person of the household. Leaving then
   * deletes it (owner decision O37-A), and the Leave confirm says so.
   */
  lastPerson?: boolean
  /**
   * Leave shows but cannot be pressed (owner decision O48). The page sets it
   * until the server has answered the member list: a list from the cache
   * restored from IndexedDB may be stale, and then `lastPerson` could be
   * wrong. A wrong `false` hides the warning while the server deletes the
   * household (O37-A).
   */
  leaveDisabled?: boolean
}

/**
 * The people of a household: name (as stored, never `capitalize`), "(you)"
 * on the caller's row, and the household role. The buttons follow
 * `memberActions`. Remove and Leave ask first (`DeleteButton`).
 */
export function MemberList({
  members,
  callerRole,
  onSetRole,
  onRemove,
  onLeave,
  leaving = false,
  removingUserIds,
  canGiveLocationRole = false,
  householdName,
  onTransfer,
  onCancelTransfer,
  pendingTransfer,
  transferBusy = false,
  lastPerson = false,
  leaveDisabled = false,
}: MemberListProps) {
  const { t } = useTranslation()
  // The person picked with "Transfer ownership…" in a role menu: the confirm
  // is open for them. One dialog for the list, outside the menus.
  // `open` is apart from `person` so the text keeps the name while the
  // dialog fades out.
  const [transfer, setTransfer] = useState<{
    person: MemberRow | null
    open: boolean
  }>({ person: null, open: false })
  // The role menu the confirm was opened from. The confirm gives the focus
  // back to it when it closes: the menu's option is gone by then, so Radix
  // alone would leave the focus on the page body.
  const transferReturnFocus = useRef<HTMLElement | null>(null)
  const pendingRowShown =
    !!pendingTransfer &&
    members.some((p) => p.userId === pendingTransfer.toUserId)
  // Every household role sees the waiting offer, read only (since 2026-12-09,
  // design guide *Read only, never hidden*). Cancel only with
  // `onCancelTransfer`, which the page passes to the owner only
  const waiting = (pending: PendingTransfer) => (
    <WaitingForAccept
      name={pending.toName}
      {...(onCancelTransfer && { onCancel: onCancelTransfer })}
      disabled={transferBusy}
    />
  )
  return (
    <>
      <ul className="flex flex-col gap-px">
        {members.map((person) => {
          const { canSetRole, canRemove, canLeave, canTransfer } =
            memberActions(callerRole, person)
          const waitsForThisPerson =
            !!pendingTransfer && pendingTransfer.toUserId === person.userId
          return (
            <li key={person.userId}>
              {/* Two rows below `lg`, the same in every language (owner
                request 2026-12-07). Row 1: the name, the role and Remove.
                Row 2: the notes, Leave and the waiting offer, under row 1. Until then the card
                was ONE wrapping flex line and the name had `flex-1` (basis
                0), so whatever fit beside it stayed there: the short TW note
                "擁有者不能離開。…" fit, the longer EN note did not, and the
                name was squeezed into a narrow column ("Mo / na"). From
                `lg` up the two rows sit side by side. */}
              <Card className="flex flex-col gap-2 py-2 lg:flex-row lg:items-center lg:gap-4">
                <div
                  data-member-row="main"
                  className="flex min-w-0 items-center gap-4 lg:flex-1"
                >
                  <CardTitle className="min-w-0 flex-1 break-words">
                    {person.displayName}
                    {person.isMe && (
                      <span className="ml-1 font-normal text-foreground-muted">
                        {t('settings.household.members.you')}
                      </span>
                    )}
                  </CardTitle>
                  {canSetRole ? (
                    <RoleMenu
                      person={person}
                      // The transfer option follows the same rules the old
                      // Transfer button did: `canTransfer`, a handler, and no
                      // open offer (one at a time).
                      offerTransfer={
                        canTransfer && !!onTransfer && !pendingTransfer
                      }
                      transferBusy={transferBusy}
                      onSetRole={onSetRole}
                      onTransfer={(trigger) => {
                        transferReturnFocus.current = trigger
                        setTransfer({ person, open: true })
                      }}
                    />
                  ) : (
                    <span className="shrink-0 text-sm text-foreground-muted">
                      {t(`roles.household.${person.role}`)}
                    </span>
                  )}
                  {/* Remove sits at the right end of row 1, after the role
                    (owner request 2026-12-07, issue #542). */}
                  {canRemove && removingUserIds?.has(person.userId) && (
                    <output className="shrink-0 text-sm text-foreground-muted">
                      {t('settings.household.members.removing')}
                    </output>
                  )}
                  {canRemove && !removingUserIds?.has(person.userId) && (
                    <DeleteButton
                      trigger={<UserMinus />}
                      buttonSize="icon"
                      buttonAriaLabel={t(
                        'settings.household.members.removeLabel',
                        {
                          name: person.displayName,
                        },
                      )}
                      dialogTitle={t('settings.household.members.remove')}
                      dialogDescription={
                        // A manager could see the token of every open `member`
                        // invite. Their own open invites are revoked with the
                        // removal (owner decision O20), but they may have copied
                        // one made by someone else. A member sees no tokens, so
                        // the extra sentence is for a manager only.
                        person.role === 'manager'
                          ? `${t('settings.household.members.removeConfirm', {
                              name: person.displayName,
                            })} ${t('settings.household.members.removeConfirmManager')}`
                          : t('settings.household.members.removeConfirm', {
                              name: person.displayName,
                            })
                      }
                      confirmLabel={t('settings.household.members.remove')}
                      confirmIcon={<UserMinus />}
                      onDelete={() => onRemove(person)}
                    />
                  )}
                </div>
                {/* Row 2. Empty (a member looking at another row) hides it,
                  so the card keeps one row and no gap. */}
                <div
                  data-member-row="details"
                  className="flex flex-wrap items-center gap-x-4 gap-y-2 empty:hidden"
                >
                  {person.email && (
                    <span className="break-all text-sm text-foreground-muted">
                      {person.email}
                    </span>
                  )}
                  {person.hasLocationRole === false && (
                    <span className="flex items-center gap-2 text-sm">
                      <span className="text-foreground-muted">
                        {t('settings.household.members.noLocationRoles')}
                      </span>
                      {/* The role is given on a location's page, with Add
                      person (O28-A). The list is one click from there. */}
                      {canGiveLocationRole && (
                        <Link
                          to="/settings/household/locations"
                          className="underline underline-offset-4"
                        >
                          {t('settings.household.members.giveLocationRole')}
                        </Link>
                      )}
                    </span>
                  )}
                  {person.isMe && person.role === 'owner' && (
                    // Why the owner's row has no Leave (households H6b task K.7).
                    <span className="text-sm text-foreground-muted">
                      {t('settings.household.members.ownerCannotLeave')}
                    </span>
                  )}
                  {waitsForThisPerson && waiting(pendingTransfer)}
                  {canLeave && leaving && (
                    <output className="text-sm text-foreground-muted">
                      {t('settings.household.members.leaving')}
                    </output>
                  )}
                  {canLeave && !leaving && (
                    <DeleteButton
                      trigger={
                        <>
                          <LogOut />
                          {t('settings.household.members.leave')}
                        </>
                      }
                      buttonVariant="destructive-outline"
                      dialogTitle={t('settings.household.members.leave')}
                      dialogDescription={t(
                        lastPerson
                          ? 'settings.household.members.lastLeaveWarning'
                          : 'settings.household.members.leaveConfirm',
                      )}
                      confirmLabel={t('settings.household.members.leave')}
                      confirmIcon={<LogOut />}
                      disabled={leaveDisabled}
                      onDelete={onLeave}
                    />
                  )}
                </div>
              </Card>
            </li>
          )
        })}
        {pendingTransfer && !pendingRowShown && (
          // The offer is for a person this list does not show (the list was
          // read before they joined, or after they left). The owner must still
          // be able to take it back.
          <li>
            <Card className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2">
              {waiting(pendingTransfer)}
            </Card>
          </li>
        )}
      </ul>
      <TransferDialog
        person={transfer.person}
        open={transfer.open}
        householdName={householdName ?? ''}
        onClose={() => setTransfer((prev) => ({ ...prev, open: false }))}
        onCloseAutoFocus={(event) => {
          const trigger = transferReturnFocus.current
          if (trigger?.isConnected) {
            event.preventDefault()
            trigger.focus()
          }
        }}
        onConfirm={(person) => onTransfer?.(person) ?? Promise.resolve()}
      />
    </>
  )
}

/**
 * The role picker of one row, for the owner: Member, Manager and, when
 * `offerTransfer`, "Transfer ownership…" below a line (owner request
 * 2026-12-07, issue #542). Until then Transfer was its own button in row 2.
 * Picking Transfer does not change the role: the value stays `person.role`
 * (the `Select` is controlled) and `onTransfer` opens the confirm.
 */
function RoleMenu({
  person,
  offerTransfer,
  transferBusy,
  onSetRole,
  onTransfer,
}: {
  person: MemberRow
  offerTransfer: boolean
  transferBusy: boolean
  onSetRole: (person: MemberRow, role: HouseholdRole) => void
  onTransfer: (trigger: HTMLElement | null) => void
}) {
  const { t } = useTranslation()
  const triggerRef = useRef<HTMLButtonElement>(null)
  return (
    <Select
      value={person.role}
      onValueChange={(next) => {
        if (next === TRANSFER) {
          // Open the confirm one task later. The Select picks an option on
          // `keydown` of Enter; opened at once, the confirm focuses its
          // Cancel button, and the `keypress` of the same Enter then presses
          // Cancel, so a keyboard user never saw the confirm.
          setTimeout(() => onTransfer(triggerRef.current), 0)
        } else if (next !== person.role)
          onSetRole(person, next as HouseholdRole)
      }}
    >
      <SelectTrigger
        ref={triggerRef}
        className="w-36 shrink-0"
        aria-label={t('settings.household.members.roleLabel', {
          name: person.displayName,
        })}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="member">{t('roles.household.member')}</SelectItem>
        <SelectItem value="manager">{t('roles.household.manager')}</SelectItem>
        {offerTransfer && (
          <>
            <SelectSeparator />
            <SelectItem value={TRANSFER} disabled={transferBusy}>
              {t('settings.household.members.transferOption')}
            </SelectItem>
          </>
        )}
      </SelectContent>
    </Select>
  )
}

/** The `Select` value of "Transfer ownership…". Not a `HouseholdRole`. */
const TRANSFER = 'transfer-ownership'

/**
 * The confirm of "Transfer ownership…" (picked in a row's role menu). Not a `DeleteButton`: nothing is deleted, so the
 * confirm is not red.
 */
function TransferDialog({
  person,
  open,
  householdName,
  onClose,
  onCloseAutoFocus,
  onConfirm,
}: {
  person: MemberRow | null
  open: boolean
  householdName: string
  onClose: () => void
  onCloseAutoFocus: (event: Event) => void
  onConfirm: (person: MemberRow) => Promise<void>
}) {
  const { t } = useTranslation()
  return (
    <AlertDialog
      open={open && person !== null}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <AlertDialogContent onCloseAutoFocus={onCloseAutoFocus}>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t('settings.household.members.transfer')}
          </AlertDialogTitle>
        </AlertDialogHeader>
        <AlertDialogDescription>
          {t('settings.household.members.transferConfirm', {
            household: householdName,
            name: person?.displayName ?? '',
          })}
        </AlertDialogDescription>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => {
              // The page catches its own errors (see `onTransfer`).
              if (person) void onConfirm(person)
            }}
          >
            {t('settings.household.members.transfer')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/**
 * "Waiting for {name} to accept", for every household role, and Cancel for
 * the owner (only the owner passes `onCancel`).
 */
function WaitingForAccept({
  name,
  onCancel,
  disabled,
}: {
  name: string
  onCancel?: () => Promise<void>
  disabled: boolean
}) {
  const { t } = useTranslation()
  return (
    <span className="flex items-center gap-2 text-sm">
      <span className="text-foreground-muted">
        {t('settings.household.members.waiting', { name })}
      </span>
      {onCancel && (
        <Button
          type="button"
          variant="neutral-ghost"
          size="sm"
          aria-label={t('settings.household.members.cancelOfferLabel', {
            name,
          })}
          disabled={disabled}
          onClick={() => {
            void onCancel?.()
          }}
        >
          {t('settings.household.members.cancelOffer')}
        </Button>
      )}
    </span>
  )
}
