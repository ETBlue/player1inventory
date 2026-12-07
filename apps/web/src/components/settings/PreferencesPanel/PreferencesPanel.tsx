import { LanguageCard } from '@/components/settings/LanguageCard'
import { ThemeCard } from '@/components/settings/ThemeCard'

interface PreferencesPanelProps {
  /**
   * Fit the 224px desktop sidebar: the cards drop their left indent, and the
   * theme buttons get smaller. The mobile accordion leaves it off.
   */
  compact?: boolean
}

/**
 * The ⚙ Preferences content: how the app looks, theme then language. The
 * same in local and cloud mode. The data mode card is NOT here: it is about
 * who you are signed in as, so it lives in `AccountPanel` (MCP design 9.3).
 * Shared by the desktop sidebar's Preferences view and the mobile
 * `/settings` accordion.
 */
export function PreferencesPanel({ compact = false }: PreferencesPanelProps) {
  return (
    <div className="space-y-px">
      <ThemeCard compact={compact} />
      <LanguageCard compact={compact} />
    </div>
  )
}
