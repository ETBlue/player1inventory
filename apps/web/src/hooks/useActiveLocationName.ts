import { useTranslation } from 'react-i18next'
import { useActiveLocation } from './useActiveLocation'

/**
 * The ACTIVE location's name, as stored (no `capitalize`), for a text that
 * names the location: "You can view My Home, but not change it." Texts must
 * name the location, never say "here" or "this location" (design guide
 * *Voice & Tone › Copy Guidelines*).
 *
 * While the active location is not known yet (the location list still
 * loads, or a render with no `ActiveLocationProvider`), it gives
 * `common.currentLocation` ("your current location" / 「你目前的據點」), so
 * a sentence is never left with a hole in it.
 */
export function useActiveLocationName(): string {
  const { t } = useTranslation()
  const { activeLocation } = useActiveLocation()
  return activeLocation?.name || t('common.currentLocation')
}
