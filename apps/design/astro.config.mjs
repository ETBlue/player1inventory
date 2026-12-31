import { defineConfig } from 'astro/config'
import starlight from '@astrojs/starlight'
import react from '@astrojs/react'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  integrations: [
    starlight({
      title: 'Player 1 Inventory — Design Guide',
      customCss: ['./src/styles/custom.css'],
      social: {
        github: 'https://github.com/ETBlue/player1inventory',
      },
      sidebar: [
        { label: 'Principles', slug: 'principles' },
        {
          label: 'Tokens',
          items: [
            { label: 'Colors', slug: 'tokens/colors' },
            { label: 'Typography', slug: 'tokens/typography' },
            { label: 'Spacing', slug: 'tokens/spacing' },
            { label: 'Motion', slug: 'tokens/motion' },
            { label: 'Effects', slug: 'tokens/effects' },
            { label: 'Theming', slug: 'tokens/theming' },
            { label: 'Layout', slug: 'tokens/layout' },
          ],
        },
        {
          label: 'Components',
          autogenerate: { directory: 'components' },
        },
        {
          label: 'Patterns',
          items: [
            { label: 'Filter Pipeline', slug: 'patterns/filter-pipeline' },
            { label: 'List Toolbars', slug: 'patterns/list-toolbars' },
            { label: 'Search', slug: 'patterns/search' },
            {
              label: 'Detail Page Top Bar',
              slug: 'patterns/detail-page-top-bar',
            },
            { label: 'Forms', slug: 'patterns/forms' },
            { label: 'Editing Together', slug: 'patterns/editing-together' },
            { label: 'Empty States', slug: 'patterns/empty-states' },
            { label: 'Back Navigation', slug: 'patterns/back-navigation' },
            { label: 'Entity Switcher', slug: 'patterns/entity-switcher' },
            { label: 'Notes', slug: 'patterns/notes' },
            {
              label: 'Add from Template',
              slug: 'patterns/add-from-template',
            },
            {
              label: 'Emergency Packs',
              slug: 'patterns/emergency-packs',
            },
            {
              label: 'Nutrients and Effects',
              slug: 'patterns/nutrients-and-effects',
            },
            { label: 'AI Suggestions', slug: 'patterns/ai-suggestions' },
            {
              label: 'Permissions and Read-only',
              slug: 'patterns/permissions',
            },
          ],
        },
        {
          label: 'Guides',
          items: [
            { label: 'Connect an AI agent (MCP)', slug: 'guides/mcp' },
          ],
        },
        {
          label: 'Accessibility',
          items: [
            { label: 'Overview', slug: 'accessibility/overview' },
            { label: 'Color Contrast', slug: 'accessibility/color-contrast' },
            { label: 'Keyboard Navigation', slug: 'accessibility/keyboard-navigation' },
          ],
        },
        {
          label: 'Voice & Tone',
          items: [
            { label: 'Overview', slug: 'voice-tone/overview' },
            { label: 'Copy Guidelines', slug: 'voice-tone/copy-guidelines' },
          ],
        },
        {
          label: '↗ Storybook',
          link: 'https://storybook.player1inventory.etblue.tw',
          attrs: { target: '_blank', rel: 'noopener noreferrer' },
        },
      ],
    }),
    react(),
  ],
  vite: {
    plugins: [tailwindcss()],
    resolve: {
      alias: {
        '@web': path.resolve(__dirname, '../web/src'),
        '@': path.resolve(__dirname, '../web/src'),
      },
    },
  },
})
