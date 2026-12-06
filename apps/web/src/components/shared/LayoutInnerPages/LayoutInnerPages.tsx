import { ArrowLeft } from 'lucide-react'
import {
  createContext,
  type ReactNode,
  type RefObject,
  useContext,
  useRef,
} from 'react'
import { useTranslation } from 'react-i18next'
import { Toolbar } from '@/components/shared/Toolbar'
import { Button } from '@/components/ui/button'
import { useAppNavigation } from '@/hooks/useAppNavigation'

interface LayoutInnerPagesProps {
  title: ReactNode
  icon?: ReactNode
  onBack?: () => void
  toolbarEnd?: ReactNode
  /**
   * A second row under the toolbar, for a page's tab row (the item page's
   * Info · Stock · Tags · Vendors · Recipes · Log). It is not scrolled with
   * the content.
   */
  tabs?: ReactNode
  children: ReactNode
}

// Exposes the scrollable content container ref to descendant tab routes
// (rendered via <Outlet>), so they can drive useScrollRestoration on the
// element that actually scrolls (the window never scrolls — see Layout).
const InnerPageScrollContext =
  createContext<RefObject<HTMLElement | null> | null>(null)

/**
 * Returns the ref to the LayoutInnerPages scroll container, or null when
 * called outside a LayoutInnerPages tree.
 */
export function useInnerPageScrollRef(): RefObject<HTMLElement | null> | null {
  return useContext(InnerPageScrollContext)
}

export function LayoutInnerPages({
  title,
  icon,
  onBack,
  toolbarEnd,
  tabs,
  children,
}: LayoutInnerPagesProps) {
  const { t } = useTranslation()
  const { goBack } = useAppNavigation('/')
  const scrollRef = useRef<HTMLDivElement>(null)

  return (
    <div className="h-[100cqh] grid grid-rows-[auto_1fr]">
      <div>
        <Toolbar className="w-[100cqw]">
          <Button
            variant="neutral-ghost"
            size="icon"
            className="lg:w-auto lg:mr-3"
            onClick={onBack ?? goBack}
            aria-label={t('common.goBack')}
          >
            <ArrowLeft />
            <span className="hidden lg:inline">{t('common.goBack')}</span>
          </Button>
          {icon}
          <h1 className="text-base font-regular truncate flex-1 min-w-0 capitalize">
            {title}
          </h1>
          {toolbarEnd}
        </Toolbar>
        {tabs}
      </div>
      <div ref={scrollRef} className="overflow-y-auto [container-type:size]">
        <InnerPageScrollContext.Provider value={scrollRef}>
          {children}
        </InnerPageScrollContext.Provider>
      </div>
    </div>
  )
}
