import { createFileRoute, Navigate } from '@tanstack/react-router'
import {
  ChefHat,
  History,
  Home,
  MapPin,
  Settings2,
  ShelvingUnit,
  SlidersHorizontal,
  Store,
  Tags,
  User,
  Users,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { HouseholdSwitcher } from '@/components/household/HouseholdSwitcher'
import { AccountLabel, AccountPanel } from '@/components/settings/AccountPanel'
import { HouseholdLabel } from '@/components/settings/HouseholdLabel'
import { PreferencesPanel } from '@/components/settings/PreferencesPanel'
import { SettingsNavCard } from '@/components/settings/SettingsNavCard'
import { Toolbar } from '@/components/shared/Toolbar'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'
import { useDataMode } from '@/hooks/useDataMode'
import { useIsDesktop } from '@/hooks/useIsDesktop'
import { usePermissions } from '@/hooks/usePermissions'

export const Route = createFileRoute('/settings/')({
  component: Settings,
})

// On desktop the household sidebar holds the settings menu, so /settings
// goes straight to the household config page. On mobile there is no
// sidebar, so /settings is a three-item accordion instead: My data, Account,
// Preferences (MCP plan task 3a.3).
function Settings() {
  const isDesktop = useIsDesktop()
  if (isDesktop) return <Navigate to="/settings/household" replace />
  return <SettingsAccordion />
}

function SettingsAccordion() {
  const { t } = useTranslation()
  const { mode } = useDataMode()
  const { canReadActivity } = usePermissions()
  // No Back button: on mobile `/settings` is one of the four bottom bar tab
  // pages, like Pantry, Shopping and Cooking, so the bottom bar is the way out
  // (owner request, 2026-12-05). From 2026-11-23 to then it was full-screen
  // with a Back button. Every page below `/settings` keeps its Back.

  return (
    <div className="h-[100cqh] grid grid-rows-[auto_1fr]">
      <Toolbar>
        <h1 className="min-w-0">{t('settings.title')}</h1>
        <span className="h-8" />
      </Toolbar>

      <div className="overflow-y-auto [container-type:size]">
        {/* All three items start open (owner request, 2026-12-04), so
            every link and preference shows without a tap. The user can
            still close each one. Nothing saves that choice: a new visit
            starts open again. */}
        <Accordion
          type="multiple"
          defaultValue={['household', 'account', 'preferences']}
        >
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

          <AccordionItem value="account">
            <AccordionTrigger className="px-4">
              <span className="flex items-center gap-4">
                <User className="h-5 w-5 text-foreground-muted shrink-0" />
                {/* The user's name in real cloud mode, "Account" otherwise.
                    The desktop 👤 button uses the same component. */}
                <AccountLabel />
              </span>
            </AccordionTrigger>
            {/* The same panels as the desktop user views, so the two cannot
                drift apart. Full width here, so not compact. */}
            <AccordionContent className="p-0">
              <AccountPanel />
            </AccordionContent>
          </AccordionItem>

          <AccordionItem value="preferences">
            <AccordionTrigger className="px-4">
              <span className="flex items-center gap-4">
                <Settings2 className="h-5 w-5 text-foreground-muted shrink-0" />
                {t('settings.user.title')}
              </span>
            </AccordionTrigger>
            <AccordionContent className="p-0">
              <PreferencesPanel />
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </div>
    </div>
  )
}
