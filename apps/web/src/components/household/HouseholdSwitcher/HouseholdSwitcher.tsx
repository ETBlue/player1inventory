import { ArrowLeftRight, ChevronRight, Loader2, Plus } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { OfflineWriteError } from '@/apollo/offlineWriteLink'
import { CreateHouseholdDialog } from '@/components/household/CreateHouseholdDialog'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogMain,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { useDataMode } from '@/hooks/useDataMode'
import { useMyHouseholds, useSwitchHousehold } from '@/hooks/useMyHouseholds'
import { cn } from '@/lib/utils'

interface HouseholdSwitcherProps {
  /**
   * `sidebar` (default): a row styled like the household sidebar's links.
   * `card`: a full-width card for the mobile `/settings` accordion, styled
   * like `SettingsNavCard`, with a description line.
   */
  variant?: 'sidebar' | 'card'
}

/**
 * **Switch to…** (households H7 task L.4; a dialog since 2026-12-10). Cloud
 * only: it renders nothing in local mode.
 *
 * **Why a dialog, and not a menu.** Switching the household changes the
 * whole app. A menu that opens in place was easy to open by accident on a
 * phone (owner request 2026-12-10). So the trigger opens a dialog, on every
 * screen size (design guide, *Components › Dialog*, *A change to the whole
 * app opens a dialog*).
 *
 * **Pick, then Switch.** The dialog lists the households as radio buttons:
 * the name as stored (no `capitalize`; a long name wraps), the person's role,
 * and "Current" on the one they act in, which starts checked. A tap on a row
 * only picks it. Nothing happens until **Switch** (the main action, right),
 * which is off while the current household is picked. **Cancel** (left)
 * closes it. So a stray tap on a row never moves the person.
 *
 * | Action | What it does |
 * |---|---|
 * | **Switch** | `useSwitchHousehold().switchTo(id)`: `setActiveHousehold`, then a page load into that household (it clears the active location and the saved cache copy) |
 * | **Create new** | closes this dialog, then opens `CreateHouseholdDialog` |
 * | Enter on a row | the same as **Switch**, only while Switch is on |
 * | **Cancel**, Escape, × | closes it; nothing changes |
 *
 * **While a switch runs** Switch spins, every row, Create new and Cancel are
 * off, and the dialog will not close. A switch that worked ends in a page
 * load, so they stay off until then. A switch that failed turns them on again
 * and shows a toast. Offline, `offlineWriteLink` has already shown its own
 * toast, so this shows nothing more.
 *
 * **Focus.** When the dialog opens, focus goes to the checked row (not to
 * the × in the header), so the arrow keys move between the rows at once. It goes back
 * to the trigger when the dialog closes. **Create new** opens the second
 * dialog in this dialog's `onCloseAutoFocus`, after it has let go of focus;
 * the second dialog then focuses its name field, and puts focus back on the
 * trigger when it closes.
 */
export function HouseholdSwitcher({
  variant = 'sidebar',
}: HouseholdSwitcherProps) {
  const { mode } = useDataMode()
  if (mode !== 'cloud') return null
  return <CloudHouseholdSwitcher variant={variant} />
}

function CloudHouseholdSwitcher({ variant }: { variant: 'sidebar' | 'card' }) {
  const { t } = useTranslation()
  const { data: households, isLoading, isError } = useMyHouseholds()
  const { switchTo, isPending } = useSwitchHousehold()
  const [open, setOpen] = useState(false)
  // The row the person picked. `null` means "not picked yet": the current
  // household is then the pick, also when the list arrives after the open.
  const [pickedId, setPickedId] = useState<string | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  // Set when **Create new** is pressed, read once by the dialog's close.
  const openingCreate = useRef(false)
  const idPrefix = useId()

  const currentId = households?.find((h) => h.isActive)?.id ?? null
  const selectedId = pickedId ?? currentId
  const canSwitch =
    !isPending && selectedId !== null && selectedId !== currentId

  // A new open starts on the current household.
  useEffect(() => {
    if (open) setPickedId(null)
  }, [open])

  async function confirmSwitch() {
    if (!canSwitch || selectedId === null) return
    try {
      await switchTo(selectedId)
    } catch (err) {
      if (err instanceof OfflineWriteError) return
      toast.error(t('householdSwitcher.switchError'))
    }
  }

  return (
    <>
      <Dialog
        open={open}
        // While a switch runs the dialog stays open: the result is a page
        // load, or an error that turns the rows on again.
        onOpenChange={(next) => {
          if (!next && isPending) return
          setOpen(next)
        }}
      >
        <DialogTrigger asChild>
          {variant === 'card' ? (
            // The look of `SettingsNavCard` (a `Card`), with spans: `Card`
            // renders `<div>`s, and a `<div>` is not valid inside a
            // `<button>`.
            <button
              ref={triggerRef}
              type="button"
              className="relative flex w-full items-center gap-4 p-3 pl-4 text-left cursor-pointer bg-background-elevated text-foreground-default"
            >
              <ArrowLeftRight
                aria-hidden="true"
                className="h-5 w-5 text-foreground-muted shrink-0"
              />
              <span className="flex flex-col">
                <span className="text-sm font-medium leading-tight">
                  {t('householdSwitcher.trigger')}
                </span>
                {/* The space keeps the name "Switch to… Move to…", not
                    "Switch to…Move to…". */}{' '}
                <span className="text-sm text-foreground-muted">
                  {t('householdSwitcher.description')}
                </span>
              </span>
              <span className="flex-1" />
              <ChevronRight
                aria-hidden="true"
                className="h-5 w-5 text-foreground-muted"
              />
            </button>
          ) : (
            <button
              ref={triggerRef}
              type="button"
              className="flex w-full items-center gap-3 px-3 py-2 rounded-md text-sm text-left cursor-pointer text-foreground-muted hover:bg-background-elevated hover:text-foreground"
            >
              <ArrowLeftRight aria-hidden="true" className="h-5 w-5 shrink-0" />
              <span className="flex-1">{t('householdSwitcher.trigger')}</span>
              <ChevronRight aria-hidden="true" className="h-4 w-4" />
            </button>
          )}
        </DialogTrigger>
        <DialogContent
          className="flex flex-col max-h-[calc(100%-2rem)]"
          onOpenAutoFocus={(event) => {
            // Focus the checked row, not the × in the header. With no row
            // yet (loading, error) Radix's own first focus stays.
            const checked = listRef.current?.querySelector<HTMLElement>(
              '[role="radio"][data-state="checked"]',
            )
            if (checked) {
              event.preventDefault()
              checked.focus()
            }
          }}
          onCloseAutoFocus={(event) => {
            if (openingCreate.current) {
              openingCreate.current = false
              event.preventDefault()
              // Open the second dialog only now, after this one has let go
              // of focus, so its name field gets the focus.
              setCreateOpen(true)
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>{t('householdSwitcher.dialogTitle')}</DialogTitle>
          </DialogHeader>
          <DialogMain className="min-h-0 overflow-y-auto space-y-3">
            <DialogDescription>
              {t('householdSwitcher.dialogDescription')}
            </DialogDescription>
            {isLoading && (
              <output className="flex items-center gap-2 text-sm text-foreground-muted">
                <Loader2
                  aria-hidden="true"
                  className="h-4 w-4 animate-spin [transform-box:fill-box]"
                />
                {t('householdSwitcher.loading')}
              </output>
            )}
            {isError && (
              <p className="text-sm text-importance-destructive-foreground">
                {t('householdSwitcher.loadError')}
              </p>
            )}
            {households && households.length > 0 && (
              <RadioGroup
                ref={listRef}
                aria-label={t('householdSwitcher.listLabel')}
                value={selectedId}
                onValueChange={setPickedId}
                // Enter on a row presses Switch, like Enter in a form field
                // (design guide, *Patterns › Forms*, *Enter submits the
                // form*). Only while Switch can be pressed.
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' || event.nativeEvent.isComposing)
                    return
                  event.preventDefault()
                  void confirmSwitch()
                }}
                disabled={isPending}
                className="gap-2"
              >
                {households.map((household) => {
                  const rowId = `${idPrefix}-${household.id}`
                  const checked = household.id === selectedId
                  return (
                    <div
                      key={household.id}
                      data-household-row={household.id}
                      className={cn(
                        'flex items-start gap-3 rounded-md border px-3 py-2',
                        checked
                          ? 'border-importance-neutral-background bg-background-elevated'
                          : 'border-accessory-default',
                      )}
                    >
                      <RadioGroupItem
                        value={household.id}
                        id={rowId}
                        className="mt-0.5 shrink-0"
                      />
                      <label
                        htmlFor={rowId}
                        className={cn(
                          'flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 text-sm',
                          isPending ? 'cursor-not-allowed' : 'cursor-pointer',
                        )}
                      >
                        <span className="min-w-0 break-words font-medium">
                          {household.name}
                        </span>
                        {/* The spaces keep the row's name "The Lin home
                            Owner Current", not "The Lin homeOwnerCurrent".
                            A flex row does not render them. */}{' '}
                        <span className="text-xs text-foreground-muted">
                          {t(`roles.household.${household.role}`)}
                        </span>
                        {household.isActive && (
                          <>
                            {' '}
                            <span className="text-xs font-medium text-foreground-muted">
                              {t('householdSwitcher.current')}
                            </span>
                          </>
                        )}
                      </label>
                    </div>
                  )
                })}
              </RadioGroup>
            )}
            <Button
              type="button"
              variant="neutral-outline"
              size="sm"
              disabled={isPending}
              onClick={() => {
                openingCreate.current = true
                setOpen(false)
              }}
            >
              <Plus aria-hidden="true" />
              {t('householdSwitcher.createNew')}
            </Button>
          </DialogMain>
          <DialogFooter>
            <Button
              type="button"
              variant="neutral-outline"
              disabled={isPending}
              onClick={() => setOpen(false)}
            >
              {t('common.cancel')}
            </Button>
            <Button
              type="button"
              disabled={!canSwitch}
              isLoading={isPending}
              onClick={() => void confirmSwitch()}
            >
              {t('householdSwitcher.switch')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <CreateHouseholdDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          triggerRef.current?.focus()
        }}
      />
    </>
  )
}
