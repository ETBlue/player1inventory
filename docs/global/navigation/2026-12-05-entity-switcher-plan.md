# Plan: the entity switcher in the top bar

Design: `2026-12-05-entity-switcher-design.md`. Brainstorming log:
`2026-12-05-brainstorming-entity-switcher.md`. Branch: `feature/entity-switcher`.
Web only. One PR into `develop`. TDD for every task; mutation-check each rule (copy the green
file aside first; never `git checkout -- <file>`).

| Task | What | Tests |
|---|---|---|
| E.1 | `components/ui/popover.tsx` and `components/ui/command.tsx` (shadcn style, repo tokens), with stories and smoke tests. Dependencies `@radix-ui/react-popover`, `cmdk`. **Changed by owner decision 5 (2026-12-05): `command.tsx` and `cmdk` removed; see E.10** | smoke tests |
| E.2 | `components/shared/EntitySwitcher` + story + smoke test + unit tests. i18n keys EN and TW | order kept as given, current marked, search by every name language and order kept, a pick calls `onSelect`, the current one does not, groups with headings, `nameClassName`, hint as description, one heading name = entity name |
| E.3 | `hooks/usePantryGroups.ts`: the three group hooks; the three group views render from them | the group view tests stay green; new hook tests for order with `stockedHere` and the unsorted entry |
| E.4 | Pantry shelf, vendor and recipe views: the switcher in row 1; `routes/index.tsx` keys each view by its id | list order = the group list (a fixture whose shelf `order` differs from name order, and one stocked only at another location), a pick navigates with `replace`, Select mode and search reset |
| E.5 | `hooks/useShoppingCartList.ts` (order of the Shopping list, used by `/shopping` too) and the cart page switcher; the cart page keyed by vendor id; the sort read from the page history | order = Shopping list in its sort (`alpha` vs `recent` fixtures), a pick replaces, Back after a switch goes to the Shopping list with its sort |
| E.6 | `lib/entityListOrder.ts` (`settingsShelfRows`, `tagListGroups`; the Settings lists use them), `hooks/useDetailLeaveGuard.ts`, and the switcher in the four Settings detail layouts (keyed by id) | order per list, the tab is kept, a shelf tab the new shelf lacks opens Info, the unsaved guard asks and switches after Discard, a pick replaces, Back after a switch goes to the list |
| E.7 | Design guide: `patterns/entity-switcher.mdx` (new page, in the sidebar), linked from `list-toolbars.mdx` and `back-navigation.mdx`. CLAUDE.md files | `pnpm design:build` |
| E.8 | E2E: `e2e/tests/entity-switcher.spec.ts` (local and cloud; in `CLOUD_SPECS`, not `NEON_SPECS`) | shelf → shelf and Back lands on the list, cart → cart, tag → tag on the Items tab, the unsaved guard, search, axe light and dark, phone width |
| E.9 | Gate, E2E by path, docs (*As built*), `docs/INDEX.md` ✅ | the whole gate twice |
| E.10 | Owner decision 5: build the switcher's search and list on `useSuggestionCombobox` (`components/shared/SuggestionList`, four optional options added: `alwaysOpen`, `initialActiveIndex`, `groupLabel`, `listClassName`), remove `cmdk` and `components/ui/command.tsx` | `SuggestionList.test.tsx` (the defaults unchanged, each option), the switcher tests, Escape returns the focus, an IME Enter does not pick; mutation checks |
