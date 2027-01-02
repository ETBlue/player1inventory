import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/i18n'
import { TemplateItemRow } from './TemplateItemsBrowser/TemplateItemRow'
import { TemplateVendorRow } from './TemplateVendorsBrowser/TemplateVendorRow'

// The template row checkboxes were named in English only until 2026-12-03.

beforeEach(async () => {
  await i18n.changeLanguage('tw')
})

afterEach(async () => {
  await i18n.changeLanguage('en')
})

describe('onboarding template rows in a TW app', () => {
  it('user sees the template row checkboxes named in TW Mandarin', () => {
    render(
      <>
        <TemplateItemRow
          name="牛奶"
          tags={[]}
          tagTypes={[]}
          isChecked={false}
          onToggle={vi.fn()}
        />
        <TemplateVendorRow name="好市多" isChecked={true} onToggle={vi.fn()} />
      </>,
    )
    expect(screen.getByRole('checkbox', { name: '加入 牛奶' })).toBeVisible()
    expect(screen.getByRole('checkbox', { name: '移除 好市多' })).toBeVisible()
  })
})
