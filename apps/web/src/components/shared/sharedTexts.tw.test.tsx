import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DeleteButton } from '@/components/shared/DeleteButton'
import { GroupByToggle } from '@/components/shared/GroupByToggle'
import { GroupCard } from '@/components/shared/GroupCard'
import { ViewToggle } from '@/components/shared/ViewToggle'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import i18n from '@/i18n'

// These texts were English only until 2026-12-03. Each test fails if a
// component goes back to a hard-coded English text.

beforeEach(async () => {
  await i18n.changeLanguage('tw')
})

afterEach(async () => {
  await i18n.changeLanguage('en')
})

describe('shared components in a TW app', () => {
  it('user sees the group and view toggles named in TW Mandarin', () => {
    render(
      <>
        <GroupByToggle current="shelf" onChange={vi.fn()} />
        <ViewToggle current="list" onChange={vi.fn()} />
      </>,
    )
    expect(screen.getByRole('button', { name: '依貨架分組' })).toBeVisible()
    expect(screen.getByRole('button', { name: '依供應商分組' })).toBeVisible()
    expect(screen.getByRole('button', { name: '依食譜分組' })).toBeVisible()
    expect(screen.getByRole('button', { name: '清單檢視' })).toBeVisible()
    expect(screen.getByRole('button', { name: '分組檢視' })).toBeVisible()
  })

  it('user sees the group card counts in TW Mandarin', () => {
    render(
      <GroupCard
        name="Pasta"
        itemCount={9}
        activeCount={7}
        outOfStockCount={2}
        lowStockCount={3}
        onClick={vi.fn()}
      />,
    )
    expect(screen.getByText('7 / 9 項使用中')).toBeInTheDocument()
    expect(screen.getByText('2 項用罄')).toBeInTheDocument()
    expect(screen.getByText('3 項偏低')).toBeInTheDocument()
  })

  it('user sees the dialog close button named in TW Mandarin', () => {
    render(
      <Dialog open>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>標題</DialogTitle>
          </DialogHeader>
        </DialogContent>
      </Dialog>,
    )
    expect(screen.getByRole('button', { name: '關閉' })).toBeInTheDocument()
  })

  it('user sees the default delete question in TW Mandarin', async () => {
    const user = userEvent.setup()
    render(<DeleteButton trigger="刪除" onDelete={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: '刪除' }))
    expect(await screen.findByText('要刪除嗎？')).toBeInTheDocument()
    expect(screen.getByText('確定要刪除嗎？')).toBeInTheDocument()
  })
})
