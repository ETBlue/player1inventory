import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { OnboardingWelcome } from '@/components/onboarding/OnboardingWelcome'
import { TemplateItemsBrowser } from '@/components/onboarding/TemplateItemsBrowser'
import { TemplateOverview } from '@/components/onboarding/TemplateOverview'
import { TemplateVendorsBrowser } from '@/components/onboarding/TemplateVendorsBrowser'
import { TemplateStockBox } from '@/components/template/TemplateStockBox'
import { useOnboardingSetup } from '@/hooks'
import { useTemplateStockTarget } from '@/hooks/useAddFromTemplate'
import { usePermissions } from '@/hooks/usePermissions'
import { useTemplate } from '@/lib/templateLoader'

// Step state machine for the onboarding flow
type OnboardingStep =
  | { type: 'welcome' }
  | { type: 'template-overview' }
  | { type: 'items-browser' }
  | { type: 'vendors-browser' }

export const Route = createFileRoute('/onboarding')({
  component: OnboardingPage,
})

function OnboardingPage() {
  const navigate = useNavigate()
  const [currentStep, setCurrentStep] = useState<OnboardingStep>({
    type: 'welcome',
  })
  const [selectedItemKeys, setSelectedItemKeys] = useState<Set<string>>(
    new Set(),
  )
  const [selectedVendorKeys, setSelectedVendorKeys] = useState<Set<string>>(
    new Set(),
  )
  const setupMutation = useOnboardingSetup()
  // The stock box (design 7.3.1): on by default in onboarding; it waits for
  // the cloud location list and never writes at the `'local'` sentinel
  const stockTarget = useTemplateStockTarget()
  const [stockOn, setStockOn] = useState(true)
  // A cloud household `member` may not run the imports (owner answer Q23)
  const { roleKnown, canEditCatalog } = usePermissions()
  // The template loads on demand (`lib/templateLoader.ts`). The load starts
  // here, on the welcome step, so it is in before the overview needs it.
  const template = useTemplate()

  const handleNavigate = (step: OnboardingStep) => {
    setCurrentStep(step)
  }

  // Auto-navigate to pantry when import completes.
  // Set onboarding-dismissed so the root redirect guard doesn't bounce us
  // back to /onboarding before the invalidated queries finish refetching.
  // Once the refetch resolves, isEmpty will be false and the guard stays idle.
  useEffect(() => {
    if (setupMutation.isSuccess) {
      localStorage.setItem('onboarding-dismissed', 'true')
      navigate({ to: '/', search: {} })
    }
  }, [setupMutation.isSuccess, navigate])

  return (
    <div className="min-h-[100cqh]">
      {currentStep.type === 'welcome' && (
        <OnboardingWelcome
          onChooseTemplate={() => handleNavigate({ type: 'template-overview' })}
          onStartFromScratch={() => {
            localStorage.setItem('onboarding-dismissed', 'true')
            navigate({ to: '/', search: {} })
          }}
          managersOnly={roleKnown && !canEditCatalog}
          templateDisabled={!roleKnown}
        />
      )}
      {currentStep.type === 'template-overview' && (
        <TemplateOverview
          selectedItemCount={selectedItemKeys.size}
          selectedVendorCount={selectedVendorKeys.size}
          totalItemCount={template?.templateItems.length ?? 0}
          totalVendorCount={template?.templateVendors.length ?? 0}
          onEditItems={() => handleNavigate({ type: 'items-browser' })}
          onEditVendors={() => handleNavigate({ type: 'vendors-browser' })}
          onBack={() => handleNavigate({ type: 'welcome' })}
          onConfirm={() => {
            setupMutation.mutate({
              itemKeys: [...selectedItemKeys],
              vendorKeys: [...selectedVendorKeys],
              stockAt:
                stockOn && stockTarget.state === 'ready'
                  ? stockTarget.locationId
                  : undefined,
            })
          }}
          confirmDisabled={stockTarget.state === 'waiting'}
          isLoading={setupMutation.isPending}
          error={setupMutation.isError ? (setupMutation.error as Error) : null}
        >
          <TemplateStockBox
            target={stockTarget}
            checked={stockOn}
            onCheckedChange={setStockOn}
          />
        </TemplateOverview>
      )}
      {currentStep.type === 'items-browser' && (
        <TemplateItemsBrowser
          selectedKeys={selectedItemKeys}
          onSelectionChange={setSelectedItemKeys}
          onBack={() => handleNavigate({ type: 'template-overview' })}
        />
      )}
      {currentStep.type === 'vendors-browser' && (
        <TemplateVendorsBrowser
          selectedKeys={selectedVendorKeys}
          onSelectionChange={setSelectedVendorKeys}
          onBack={() => handleNavigate({ type: 'template-overview' })}
        />
      )}
    </div>
  )
}
