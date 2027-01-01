import type { Meta, StoryObj } from '@storybook/react'
import { fn, screen, userEvent } from 'storybook/test'
import { ClientTooOldScreen } from '.'

// The REAL screen (client version check, design
// docs/global/pwa/2026-12-10-client-version-check-design.md, D8). `onReload`
// is a spy, so pressing Reload in Storybook does not reload Storybook. The
// default, `reloadToNewVersion`, is tested in `apollo/clientTooOld.test.ts`.

const meta = {
  title: 'Components/App Shell/ClientTooOldScreen',
  component: ClientTooOldScreen,
  parameters: { layout: 'fullscreen' },
  args: { onReload: fn(async () => {}) },
} satisfies Meta<typeof ClientTooOldScreen>

export default meta
type Story = StoryObj<typeof meta>

/** What the page shows after the server refused it as too old. */
export const Default: Story = {}

/**
 * After a press on Reload, while the new version loads. The spy never
 * settles, so the button stays off.
 */
export const Reloading: Story = {
  args: { onReload: fn(() => new Promise<void>(() => {})) },
  play: async () => {
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Reload' }))
    await screen.findByRole('button', { name: 'Reloading…' })
  },
}
