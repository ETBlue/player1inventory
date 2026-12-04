import { createFileRoute, Navigate } from '@tanstack/react-router'
import {
  ArrowLeft,
  ChefHat,
  History,
  Home,
  MapPin,
  ShelvingUnit,
  SlidersHorizontal,
  Store,
  Tags,
  User,
  Users,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { HouseholdSwitcher } from '@/components/household/HouseholdSwitcher'
import { HouseholdLabel } from '@/components/settings/HouseholdLabel'
import { SettingsNavCard } from '@/components/settings/SettingsNavCard'
import {
  UserLabel,
  UserSettingsPanel,
} from '@/components/settings/UserSettingsPanel'
import { Toolbar } from '@/components/shared/Toolbar'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'
import { Button } from '@/components/ui/button'
import { useAppNavigation } from '@/hooks/useAppNavigation'
import { useDataMode } from '@/hooks/useDataMode'
import { useIsDesktop } from '@/hooks/useIsDesktop'
import { usePermissions } from '@/hooks/usePermissions'

export const Route = createFileRoute('/settings/')({
  component: Settings,
})

// On desktop the household sidebar holds the settings menu, so /settings
// goes straight to the household config page. On mobile there is no
// sidebar, so /settings is a two-item accordion instead.
function Settings() {
  const isDesktop = useIsDesktop()
  if (isDesktop) return <Navigate to="/settings/household" replace />
  return <SettingsAccordion />
}

function SettingsAccordion() {
  const { t } = useTranslation()
  const { mode } = useDataMode()
  const { canReadActivity } = usePermissions()
  // The same Back as the desktop household sidebar's: this page is the mobile
  // copy of that sidebar, and mobile settings pages have no bottom bar (owner
  // request, 2026-11-23), so this is the way out of settings. It follows the
  // one Back rule (`lib/backTarget.ts`): the page the user came from (also a
  // lower one, when it opened this page), else the first higher page in the
  // history, else `/`.
  const { goBack } = useAppNavigation('/')

  return (
    <div className="h-[100cqh] grid grid-rows-[auto_1fr]">
      <Toolbar>
        <Button
          variant="neutral-ghost"
          size="icon"
          className="shrink-0"
          aria-label={t('navigation.back')}
          onClick={goBack}
        >
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <h1 className="min-w-0">{t('settings.title')}</h1>
        <span className="h-8" />
      </Toolbar>

      <div className="overflow-y-auto [container-type:size]">
        {/* Both items start open (owner request, 2026-12-04), so every
            link and preference shows without a tap. The user can still
            close each one. Nothing saves that choice: a new visit starts
            open again. */}
        <Accordion type="multiple" defaultValue={['household', 'user']}>
          <AccordionItem value="household">
            <AccordionTrigger className="px-4">
              <span className="flex items-center gap-4">
                <Home className="h-5 w-5 text-foreground-muted shrink-0" />
                {/* The household's name in cloud mode, "My data" in local
                    mode. The desktop 🏠 link uses the same component. */}
                <span className="min-w-0 break-words">
                  <HouseholdLabel />
                </span>
              </span>
            </AccordionTrigger>
            <AccordionContent className="p-0 space-y-px">
              <SettingsNavCard
                icon={SlidersHorizontal}
                label={t('settings.household.general.label')}
                description={t('settings.household.general.description')}
                to="/settings/household"
              />
              {/* Second, as the design numbers it. Cloud only: local mode
                  has no members (households H5b task G.9). */}
              {mode === 'cloud' && (
                <SettingsNavCard
                  icon={Users}
                  label={t('settings.household.members.title')}
                  description={t('settings.household.members.description')}
                  to="/settings/household/members"
                />
              )}
              <SettingsNavCard
                icon={MapPin}
                label={t('settings.locations.label')}
                description={t('settings.locations.description')}
                to="/settings/household/locations"
              />
              <SettingsNavCard
                icon={ShelvingUnit}
                label={t('settings.shelves.label')}
                description={t('settings.shelves.description')}
                to="/settings/household/shelves"
              />
              <SettingsNavCard
                icon={Store}
                label={t('settings.vendors.label')}
                description={t('settings.vendors.description')}
                to="/settings/household/vendors"
              />
              <SettingsNavCard
                icon={ChefHat}
                label={t('settings.recipes.label')}
                description={t('settings.recipes.description')}
                to="/settings/household/recipes"
              />
              <SettingsNavCard
                icon={Tags}
                label={t('settings.tags.label')}
                description={t('settings.tags.description')}
                to="/settings/household/tags"
              />
              {/* Eighth, after Tags. Owner and managers in cloud only:
                  local mode has no log (households H6 task J.6). */}
              {mode === 'cloud' && canReadActivity && (
                <SettingsNavCard
                  icon={History}
                  label={t('settings.household.activity.title')}
                  description={t('settings.household.activity.description')}
                  to="/settings/household/activity"
                />
              )}
              {/* Ninth, **Switch to…** (households H7 task L.4). It opens
                  the dropdown, not a page. Cloud only, every role: it
                  renders nothing in local mode. */}
              <HouseholdSwitcher variant="card" />
            </AccordionContent>
          </AccordionItem>

          <AccordionItem value="user">
            <AccordionTrigger className="px-4">
              <span className="flex items-center gap-4">
                <User className="h-5 w-5 text-foreground-muted shrink-0" />
                {/* The user's name in cloud mode, "Preferences" in local
                    mode. The desktop 👤 button uses the same component. */}
                <UserLabel />
              </span>
            </AccordionTrigger>
            {/* The same panel as the desktop user sidebar, so the two cannot
                drift apart. Full width here, so not compact. */}
            <AccordionContent className="p-0">
              <UserSettingsPanel />
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </div>
    </div>
  )
}
