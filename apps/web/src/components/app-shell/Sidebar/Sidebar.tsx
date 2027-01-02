import { Link, useLocation } from '@tanstack/react-router'
import {
  CookingPot,
  Home,
  type LucideIcon,
  Settings2,
  ShoppingCart,
  User,
  Warehouse,
} from 'lucide-react'
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { AccountLabel } from '@/components/account/AccountPanel'
import { HouseholdLabel } from '@/components/household/HouseholdLabel'
import { LocationSwitcher } from '@/components/location/LocationSwitcher'
import { useIsDesktop } from '@/hooks/useIsDesktop'
import { isFullscreenPage, isHouseholdSettingsPage } from '@/lib/layoutRules'
import { cn } from '@/lib/utils'
import { HouseholdSidebar } from './HouseholdSidebar'
import { UserSidebar, type UserView } from './UserSidebar'

// The three location-aware destinations. The settings entries are *not* here:
// they are global, so they render in their own block pinned to the bottom of
// the sidebar, away from the location switcher and the routes it scopes.
const navRoutes = [
  { to: '/', labelKey: 'navigation.pantry', icon: Warehouse },
  { to: '/shopping', labelKey: 'navigation.shopping', icon: ShoppingCart },
  { to: '/cooking', labelKey: 'navigation.cooking', icon: CookingPot },
] as const

// 🏠 The household's name in cloud mode, "My data" in local mode
// (`HouseholdLabel`, households H3a task 3.13). The 👤 Account and
// ⚙ Preferences entries below it are buttons, not links: the user views have
// no route (MCP plan task 3a.2).
const householdRoute = {
  to: '/settings/household',
  labelKey: 'settings.household.title',
  icon: Home,
} as const

type SidebarRoute = {
  to: (typeof navRoutes)[number]['to'] | typeof householdRoute.to
  labelKey: string
  icon: LucideIcon
}

export function Sidebar() {
  const { t } = useTranslation()
  const location = useLocation()
  const desktop = useIsDesktop()
  const pathname = location.pathname

  // The user views have no route, so which one is open lives here. A reload
  // closes it, and opening it does not navigate.
  const [userView, setUserView] = useState<UserView | null>(null)
  // After Back, focus returns to the button that opened the view. That
  // button was unmounted while the view was open, so remember which one.
  const [focusButton, setFocusButton] = useState<UserView | null>(null)

  // Any pathname change closes the user view. So when the URL becomes a
  // household settings page, the household view shows, and coming back to a
  // main page later shows the main view, not a user view left open earlier.
  // This is React's "adjust state while rendering" pattern rather than an
  // effect, so no frame ever shows the user view on the new page. A search
  // string change (for example the pantry's `?groupBy=`) keeps it open.
  const [openedOn, setOpenedOn] = useState(pathname)
  if (openedOn !== pathname) {
    setOpenedOn(pathname)
    setUserView(null)
    setFocusButton(null)
  }

  if (isFullscreenPage(pathname, { desktop, search: location.search })) {
    return null
  }

  return (
    <nav
      aria-label={t('navigation.sidebarLabel')}
      className="hidden lg:flex flex-col w-56 min-h-[100cqh] bg-background-surface border-r border-accessory-default"
    >
      {/* The URL decides the household view: on `/settings/household` and its
          list pages it replaces the main one. Otherwise the 👤 Account and
          ⚙ Preferences buttons decide between their view and the main view. */}
      {isHouseholdSettingsPage(pathname) ? (
        <HouseholdSidebar />
      ) : userView ? (
        <UserSidebar
          view={userView}
          onBack={() => {
            setFocusButton(userView)
            setUserView(null)
          }}
        />
      ) : (
        <MainSidebar
          pathname={pathname}
          focusButton={focusButton}
          onOpenView={(view) => {
            setUserView(view)
            setFocusButton(null)
          }}
        />
      )}
    </nav>
  )
}

function MainSidebar({
  pathname,
  focusButton,
  onOpenView,
}: {
  pathname: string
  focusButton: UserView | null
  onOpenView: (view: UserView) => void
}) {
  const { t } = useTranslation()
  const accountButtonRef = useRef<HTMLButtonElement>(null)
  const preferencesButtonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (focusButton === 'account') accountButtonRef.current?.focus()
    if (focusButton === 'preferences') preferencesButtonRef.current?.focus()
  }, [focusButton])

  // The 👤 and ⚙ buttons. `aria-expanded` is always false while a button is
  // visible: its view replaces the main view, so the button is gone while the
  // view is open. It still tells a screen reader that the button opens
  // something instead of going to a page.
  const renderViewButton = (
    view: UserView,
    ref: RefObject<HTMLButtonElement | null>,
    Icon: LucideIcon,
    label: ReactNode,
  ) => (
    <button
      ref={ref}
      type="button"
      aria-expanded={false}
      onClick={() => onOpenView(view)}
      className="flex items-center gap-3 px-3 py-2 rounded-md text-sm text-left text-foreground-muted hover:bg-background-elevated hover:text-foreground cursor-pointer"
    >
      <Icon className="h-5 w-5 shrink-0" />
      <span className="min-w-0 truncate">{label}</span>
    </button>
  )

  // Shared by both blocks so the pinned entry keeps exactly the styling, icon
  // and active-state logic of the links above it.
  // `label` replaces `t(labelKey)` when given. The household link passes
  // `HouseholdLabel`, which can be a long name, so it truncates.
  const renderLink = (
    { to, labelKey, icon: Icon }: SidebarRoute,
    label?: ReactNode,
  ) => {
    const isActive = pathname === to || (to !== '/' && pathname.startsWith(to))

    return (
      <Link
        key={to}
        to={to}
        className={cn(
          'flex items-center gap-3 px-3 py-2 rounded-md text-sm',
          isActive
            ? 'text-foreground-emphasized bg-background-elevated'
            : 'text-foreground-muted hover:bg-background-elevated hover:text-foreground',
        )}
      >
        <Icon className="h-5 w-5 shrink-0" />
        {label === undefined ? (
          <span>{t(labelKey)}</span>
        ) : (
          <span className="min-w-0 truncate">{label}</span>
        )}
      </Link>
    )
  }

  return (
    <>
      <h1 className="px-5 py-4 font-rosario">{t('appName')}</h1>
      {/* Desktop home for the active-location selector. The page toolbars mount
          the compact variant with `lg:hidden`, so exactly one is visible at any
          width. Fullscreen pages return null above and have no switcher — same
          as today. The household view has none either: its pages are not
          scoped to a location. */}
      <div className="px-2 pb-3">
        <LocationSwitcher variant="full" />
      </div>
      <div className="flex flex-col gap-1 px-2">
        {navRoutes.map((route) => renderLink(route))}
      </div>
      {/* The settings entries are global, not location-aware — pin them to the
          bottom so the switcher and the routes it scopes read as one group and
          settings as another. `mt-auto` works because <nav> is a flex column
          with min-h-[100cqh]. */}
      <div className="mt-auto flex flex-col gap-1 px-2 pb-2">
        {renderLink(householdRoute, <HouseholdLabel />)}
        {/* 👤 The user's name in real cloud mode, else "Account". */}
        {renderViewButton('account', accountButtonRef, User, <AccountLabel />)}
        {renderViewButton(
          'preferences',
          preferencesButtonRef,
          Settings2,
          t('settings.user.title'),
        )}
      </div>
    </>
  )
}
