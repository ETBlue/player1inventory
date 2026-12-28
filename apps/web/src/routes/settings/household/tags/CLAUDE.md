### Tag Management

Tag detail page at `/settings/household/tags/$id` with Info and Items tabs, mirroring vendor detail page pattern.

**Tag detail page**: `src/routes/settings/household/tags/$id.tsx` — Tabbed layout (Info + Items; tabs in row 2 since 2026-12-07; see `routes/settings/CLAUDE.md`, *The tabs in row 2*). Info tab: edit tag name, tag type, and parent tag; Save is in the top bar (since 2026-12-07, issue #540; see `routes/settings/CLAUDE.md`, *Save in the top bar on the detail pages*). Items tab: combined search+create input with a searchable checklist of all items showing their current tag assignments; a tick changes only a draft, and the top bar Save writes every tick in one write (`useSetTagItems`, since location items tab plan PR W3). "Select all shown" ticks the shown rows. Rows keep their group (assigned / not) from the saved list until Save. Typing a name that matches no items reveals a `+ Create "<name>"` row — clicking it or pressing Enter creates the item inline (no dialog) and immediately assigns it to this tag; pressing Escape clears the input.

The Items tab is a **global** assignment surface: rows carry `showStock={false}`, order is assigned-then-unassigned with no active/inactive split, and create-from-search opens Add Item (`NewItemDialog`) with a `context` (`catalogOnly: true` and this page's own part), so the new item is stocked in no location and a template can fill it (search Create design, 2026-12-04). See `settings/CLAUDE.md` for the three rules.

**Tag badge visual style**: `TagBadge` uses the tint variant (`${tagType.color}-tint`) — light background, colored border, dark text. On the tags list page, each badge is paired with an X (delete) button whose border and icon color match the badge's border color. This uses `TAG_COLOR_BORDER` and `TAG_COLOR_TEXT` lookup tables (static `Record<TagColor, string>` maps) in `src/routes/settings/household/tags/index.tsx` to avoid dynamic Tailwind class names that won't survive production builds.

**Item counts on the list page** (since 2026-12-05): `TagSettings` calls `useItemCountsByTag()` once and passes each badge its count (`DraggableTagBadge`'s `itemCount`, `TagBadge`'s `count`, the drag overlay too). The delete confirm reads the same number. Before, every badge called `useItemCountByTag`, so in cloud the page sent one `ItemCountByTag` per tag, and again on every catalog change. The tag detail page still uses `useItemCountByTag` for its one tag. E2E: `e2e/tests/settings/tags.spec.ts`, *user sees every tag count on the tags page from one request* (cloud). Design: `docs/features/tags/2026-12-05-item-counts-by-tag-design.md`.

**Tag type modification**: Users can change a tag's type in two ways:
1. **Drag-and-drop** (tags list page `/settings/household/tags`): Drag tag badges between tag type cards. Saves immediately with 5-second undo toast.
2. **Select dropdown** (tag detail Info tab): Choose tag type from dropdown. Saves with the top bar Save, respects dirty state. After a Save the type counts as saved (`TagInfoForm` moves its type and parent baselines on a save since issue #540; before, they never moved, which nobody saw because Save went back).

Uses `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities` for accessible drag-and-drop.

**Dirty state**: `src/hooks/useTagLayout.tsx` — same pattern as `useVendorLayout`. Navigation guard on parent layout covers the Info tab and the Items tab's draft. Leaving it with edits opens `UnsavedChangesDialog` (Cancel · Discard · Save); see `routes/settings/CLAUDE.md`, *The unsaved-changes dialog on the detail pages*.

**Navigation:**

Back button and post-action navigation use `useAppNavigation()`: the one Back rule of `lib/backTarget.ts` (page levels; see `apps/web/src/hooks/CLAUDE.md`). The layout's Back falls back to the tag list. After a save the page stays (since 2026-12-07, issue #540; before, Save went Back). After a delete it goes Back by the same rule (fallback `/`).

**Entry point:** Click tag badge on tags list page (`/settings/household/tags`) to navigate to tag detail page.

**Keyboard on the tags list** (a11y sweep, 2026-12-03, `docs/global/bugs/2026-12-03-bug-a11y-keyboard-sweep.md`):

| Tag | Tab stop | Enter | Space |
|---|---|---|---|
| can be dragged (owner or manager, top-level tag) | the dnd-kit wrapper (`role="button"`, "sortable") | opens the tag page; during a drag it drops the tag | picks the tag up for a drag |
| cannot be dragged (a household `member`, or any child tag) | a real `Link` | opens the tag page | nothing |

dnd-kit's keyboard sensor starts a drag on Enter AND Space. `DraggableTagBadge` puts its own `onKeyDown` into the `listeners` object it spreads: Enter is taken first while no drag runs, and every other key goes on to dnd-kit. Each tag type card has its own drag instructions id (`useId()`); the text says "Press Enter to open a tag. Press Space to pick up a tag…". Tests: `tags/index.keyboard.test.tsx` (manager and member, top-level and child tag, Space then Enter); E2E in `e2e/tests/settings/tags.spec.ts` (*user can open a tag from the keyboard on the tags list*, local and cloud).

**Nested tags**: Tags support a `parentId` field. Child tags appear indented under their parent in the list and filter dropdown, with tree connector lines (vertical `border-r` per ancestor level + horizontal connector). The parent selector is a Select in `TagInfoForm` showing tags of the same type. When deleting a parent tag that has children, a cascade-or-orphan dialog appears (cascade deletes children; orphan unsets their parentId). `useTagsWithDepth` computes `depth` for each tag via a depth-first traversal.

**Tag type creation and editing**: "New Tag Type" button opens a top-bar dialog (`TagTypeInfoForm`) instead of an inline input. Edit tag type (name + color) via the pencil icon on each tag type card, also using `TagTypeInfoForm`. Both paths share the same form component.

**`TagTypeInfoForm`** (`src/components/tag/TagTypeInfoForm/index.tsx`) — shared form for creating and editing tag types. Fields: name (first), color (second). Owns local state; exposes `onSave({ name, color })`. Validates that name is non-empty before enabling Save.

**Files:**
- `src/routes/settings/household/tags/$id.tsx` - Parent layout with tabs and navigation guard
- `src/routes/settings/household/tags/$id/index.tsx` - Info tab (name, type, parent editing)
- `src/routes/settings/household/tags/$id/items.tsx` - Items tab
- `src/routes/settings/household/tags/index.tsx` - Tags list page with drag-and-drop and nested hierarchy
- `src/hooks/useTagLayout.tsx` - Dirty state, `SaveControl` and the top bar Save slot (`saveSlot`)
- `src/components/tag/TagInfoForm/index.tsx` - Presentational form (name, type, parent; owns local state; onSave(data), onDirtyChange, typeReadonly?, saveSlot?, footerSlot?). With `saveSlot` its Save goes to the top bar (the tag page); with `footerSlot` to the dialog footer, after the dialog's Cancel (the Add Tag dialog, since 2026-12-09); with neither, a full-width Save at the end of the form
- `src/components/tag/TagTypeInfoForm/index.tsx` - Shared form for tag type create/edit (name, color; owns local state; onSave(data), footerSlot?). Both tag type dialogs pass `footerSlot`, so Save sits in the dialog footer after the dialog's Cancel (since 2026-12-09)

### What a household member sees (cloud, households H5 task F.5)

A household `member` may read the catalog but not change it. The server checks every write (`requireCatalogRole`); the page only hides what would fail. All of it reads `usePermissions()` (`src/hooks/usePermissions.ts`). Local mode is unchanged.

- **List page:** no New Tag Type, no edit, no delete, no New Tag, and no drag between types. A `ReadOnlyNote` above the list says "Only a household owner or manager can add or change these." (`settings.catalogReadOnly`). It shows on an EMPTY page too (no tag types at all), because then the note is the only thing that says why there is no New Tag Type. Before the F.5 review it needed at least one tag type, and a member saw an empty page with no reason.
- **Info tab:** the name is `readOnly`, the type and parent selects are disabled, no Save, no Delete, and the note "Only a household owner or manager can change this." (`settings.catalogReadOnlyItem`).
- **Items tab:** the checkboxes are disabled, with no Save and no "Select all shown". They still show which items carry the tag.
- **Add Tag dialog:** it opens only from New Tag, which a member does not see, so its form is never read only.
- **View a tag type** (since 2026-12-09, design guide *Read only, never hidden*): instead of the pencil, a member gets a **View** button on each tag type card (`Eye` icon, named `settings.tags.tagType.viewLabel`, "View {name}"; only once `roleKnown`). It opens `EditTagTypeDialog readOnly`: title `settings.tags.tagType.viewTitle` ("Tag Type"), the `settings.catalogReadOnlyItem` note, the name read only, the colour select disabled (`ColorSelect disabled`), the full description read only, and a lone filled **Done** on the right (not "Close": the dialog's ✕ has that name). A tag type has no page, so before this a member read its description only as one cut-off line. Tests: `catalogReadOnly.test.tsx` (*and a tag type*, member and manager), `EditTagTypeDialog.stories.test.tsx` (`ReadOnly`).

- **While the role is not known** (`usePermissions().roleKnown` is `false`: `GetHousehold` is loading, or it failed with nothing cached), the write controls are hidden too, but no note shows. The note would be untrue for an owner.
- **The Info form waits for the role before it mounts** (`isLoading`). Its name field has `autoFocus={readOnly ? false : 'whenIdle'}`, and React focuses only on mount, so a form mounted read-only while the role loads would never take the focus for an owner. If the role cannot be read, the form shows read only, with no note. `'whenIdle'` focuses only when nothing else on the page has the focus, so a late form never closes the open title switcher (bug doc `docs/global/bugs/2026-12-28-bug-neon-locations-timeout.md`).
- **Search on the Items tab:** a member gets no `+ Create`, and a line under the search row says why: `items.createReadOnly` ("Only a household owner or manager can create a new item."). Same trigger as the button: a search with no exact match.
- **Tests:** `routes/settings/household/catalogReadOnly.test.tsx` (list), `catalogDetailReadOnly.test.tsx` and `catalogInfoRoleArrives.test.tsx` (Info tab), `catalogItemsReadOnly.test.tsx` (Items tab). Each role test has a member and a manager who differ only in the household role.

**Names in two languages** (catalog names PR 5): the tag and tag type name field is a `LocalizedNameField` with an **Other languages** fold, and a create stores the typed name under the app language. See `routes/settings/CLAUDE.md`, *The name field on the detail pages*.

**Description** (notes plan PR 6): the tag (and tag type, in its edit dialog) Info tab has a Description field under the
name, saved by the top bar Save, read only for a household member; the list shows it as a
muted line. See `routes/settings/CLAUDE.md`, *Descriptions*.
