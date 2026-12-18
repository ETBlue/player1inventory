import { createFileRoute, Navigate } from '@tanstack/react-router'
import { Home, Settings2, User } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { HouseholdSwitcher } from '@/components/household/HouseholdSwitcher'
import { BuiltInChangedCount } from '@/components/reference/BuiltInChangedCount'
import { AccountLabel, AccountPanel } from '@/components/settings/AccountPanel'
import { HouseholdLabel } from '@/components/settings/HouseholdLabel'
import { LinkSuggestionsCount } from '@/components/settings/LinkSuggestionsCount'
import { MissingNamesCount } from '@/components/settings/MissingNamesCount'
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
import { visibleHouseholdSettingsPages } from '@/lib/householdSettingsPages'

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
  const pages = visibleHouseholdSettingsPages({ mode, canReadActivity })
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
              {/* The household pages, from the one list the household
                  sidebar and the title switcher use too
                  (`lib/householdSettingsPages.ts`): Members is second and
                  cloud only (households H5b task G.9); Activity is last,
                  cloud only, for `canReadActivity` (H6 task J.6). */}
              {pages.map((page) => (
                <SettingsNavCard
                  key={page.to}
                  icon={page.icon}
                  label={t(page.labelKey)}
                  description={t(page.descriptionKey)}
                  to={page.to}
                  badge={
                    page.countsMissingNames ? (
                      <MissingNamesCount />
                    ) : page.countsBuiltInChanged ? (
                      <BuiltInChangedCount kind={page.countsBuiltInChanged} />
                    ) : page.countsLinkSuggestions ? (
                      <LinkSuggestionsCount />
                    ) : undefined
                  }
                />
              ))}
              {/* Ninth, **Switch to…** (households H7 task L.4). It opens
                  a dialog, not a page. Cloud only, every role: it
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
