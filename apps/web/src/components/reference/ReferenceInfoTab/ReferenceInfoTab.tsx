import { Copy, RotateCcw, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { NotesSeparator } from '@/components/notes/NotesSeparator'
import {
  NutrientFacts,
  RetiredNote,
} from '@/components/reference/NutrientFacts'
import { OriginBadges } from '@/components/reference/ReferenceBadges'
import { ReferenceCompare } from '@/components/reference/ReferenceCompare'
import {
  ReferenceInfoForm,
  type ReferenceInfoSave,
} from '@/components/reference/ReferenceInfoForm'
import type { ReferencePageKind } from '@/components/reference/ReferenceListPage'
import { DeleteButton } from '@/components/shared/DeleteButton'
import { ReadOnlyNote } from '@/components/shared/ReadOnlyNote'
import { Button } from '@/components/ui/button'
import { useAppNavigation } from '@/hooks/useAppNavigation'
import { useAppLanguage, useDisplayName } from '@/hooks/useDisplayName'
import {
  useEffects,
  useNutrients,
  useOwnReferenceWrites,
  useReferenceOverride,
} from '@/hooks/useNutrients'
import { usePermissions } from '@/hooks/usePermissions'
import { useReferenceLayout } from '@/hooks/useReferenceLayout'
import { descriptionText, differingFields } from '@/lib/referencePages'
import type { EffectView, NutrientView } from '@/lib/referenceView'
import { showSaveError } from '@/lib/saveError'

/**
 * The Info tab of a nutrient or an effect (catalog templates design 10.2.3,
 * 10.2.4 and 10.9):
 *
 * | Origin | What the page shows |
 * |---|---|
 * | built in | the values read only, and "Make a household version" (owner or manager): the form opens with the built-in values |
 * | household version | the form with the household values, both values side by side, "Restore the built-in value" with a confirm; when the built-in value changed, "Keep the household version" and "Use the built-in value" |
 * | own | the form, and Delete |
 *
 * A nutrient also shows its parent, limits and standard ids, read only.
 */
export function ReferenceInfoTab({
  kind,
  refId,
}: {
  kind: ReferencePageKind
  refId: string
}) {
  const nutrients = useNutrients()
  const effects = useEffects()
  const { canEditCatalog, isLoading: rolesLoading } = usePermissions()
  const rows: Array<NutrientView | EffectView> =
    (kind === 'nutrient' ? nutrients.data : effects.data) ?? []
  const row = rows.find((r) => r.ref === refId)
  if (!row || rolesLoading) return null
  return (
    <InfoTabBody
      // A new origin (a version made or restored) starts a clean form
      key={row.origin}
      kind={kind}
      row={row}
      canEdit={canEditCatalog}
      parentOf={(ref) => nutrients.data?.find((n) => n.ref === ref)}
    />
  )
}

function InfoTabBody({
  kind,
  row,
  canEdit,
  parentOf,
}: {
  kind: ReferencePageKind
  row: NutrientView | EffectView
  canEdit: boolean
  parentOf: (ref: string) => NutrientView | undefined
}) {
  const { t } = useTranslation()
  const language = useAppLanguage()
  const displayName = useDisplayName()
  const { roleKnown } = usePermissions()
  const { goBack } = useAppNavigation()
  const layout = useReferenceLayout()
  const override = useReferenceOverride()
  const own = useOwnReferenceWrites()
  const [making, setMaking] = useState(false)
  const key = row.ref.slice(2)
  const section = kind === 'nutrient' ? 'nutrients' : 'effects'

  const editable = canEdit && (row.origin !== 'builtIn' || making)

  const save = (data: ReferenceInfoSave): Promise<void> => {
    let write: Promise<void>
    if (row.origin === 'own') {
      const input = {
        names: data.names,
        links: data.links,
        ...(data.description !== undefined && {
          description: data.description,
        }),
      }
      write =
        kind === 'nutrient'
          ? own.updateNutrient(row.ref, input)
          : own.updateEffect(row.ref, {
              ...input,
              ...(data.goodDirection !== undefined && {
                goodDirection: data.goodDirection,
              }),
            })
    } else {
      // A household version stores only what differs. The stored
      // household text is sent again, or a save of the names alone would
      // drop it; the built-in text is never copied in
      const description =
        data.description ??
        (typeof row.description === 'string' && row.builtIn !== null
          ? row.description
          : undefined)
      write = override.setOverride(kind, key, {
        names: data.names,
        links: data.links,
        ...(description !== undefined && { description }),
        // Only what differs from the built-in value is stored
        ...(data.goodDirection != null && {
          goodDirection: data.goodDirection,
        }),
      })
    }
    return write.then(
      () => setMaking(false),
      (err: unknown) => {
        showSaveError(err, { catalog: true })
        throw err
      },
    )
  }

  const restoreButton = (label: string) => (
    <DeleteButton
      trigger={
        <>
          <RotateCcw />
          {label}
        </>
      }
      buttonVariant="neutral-outline"
      dialogTitle={t('reference.restoreTitle')}
      dialogDescription={
        <>
          {t('reference.restoreBody')}
          <ReferenceCompare row={row} className="mt-3 text-left" />
        </>
      }
      confirmLabel={t('reference.restore')}
      confirmIcon={<RotateCcw />}
      onDelete={() => override.restore(kind, key).then(() => {})}
    />
  )

  const parent =
    'parentRef' in row && row.parentRef !== null
      ? parentOf(row.parentRef)
      : undefined

  return (
    <div className="p-4 bg-background-elevated min-h-[100cqh]">
      <div className="max-w-2xl mx-auto space-y-4">
        {roleKnown && !canEdit && (
          <ReadOnlyNote
            className="px-0"
            text={t('settings.catalogReadOnlyItem')}
          />
        )}
        <div className="flex flex-wrap items-center gap-2">
          <OriginBadges
            origin={row.origin}
            builtInChanged={row.builtInChangedSince}
          />
        </div>
        {row.retired && <RetiredNote retired={row.retired} />}

        {row.origin === 'builtIn' && !making && (
          <div className="space-y-2">
            <p className="text-sm text-foreground-muted">
              {t('reference.builtInHint')}
            </p>
            {canEdit && (
              <Button
                variant="neutral-outline"
                icon={<Copy />}
                onClick={() => setMaking(true)}
              >
                {t('reference.makeVersion')}
              </Button>
            )}
          </div>
        )}
        {making && (
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm text-foreground-muted flex-1">
              {t('reference.makingHint')}
            </p>
            <Button variant="neutral-ghost" onClick={() => setMaking(false)}>
              {t('common.cancel')}
            </Button>
          </div>
        )}

        {row.builtInChangedSince && canEdit && (
          <div className="rounded-md border border-status-warning-background p-3 space-y-2">
            <p className="text-sm">
              {t('reference.changedBody', {
                fields: differingFields(row, language)
                  .map((field) => t(`reference.fields.${field}`))
                  .join(', '),
              })}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="neutral-outline"
                onClick={() =>
                  override
                    .keep(kind, key)
                    .catch((err: unknown) =>
                      showSaveError(err, { catalog: true }),
                    )
                }
              >
                {t('reference.keep')}
              </Button>
              {restoreButton(t('reference.useBuiltIn'))}
            </div>
          </div>
        )}

        <ReferenceInfoForm
          // Opening the household version form mounts it again, editable
          key={editable ? 'edit' : 'read'}
          idPrefix={kind}
          names={row.names}
          description={descriptionText(row.description, language)}
          links={row.links}
          {...('goodDirection' in row && {
            goodDirection: row.goodDirection,
            // A household version cannot remove a built-in good direction.
            // A built-in row has `builtIn: null`: its own value is the app's
            allowNoGoodDirection:
              row.origin === 'own' ||
              (row.origin === 'builtIn'
                ? row.goodDirection == null
                : row.builtIn?.goodDirection == null),
          })}
          onSave={save}
          isPending={override.isPending || own.isPending}
          onDirtyChange={layout.registerDirtyState}
          onSaveControlChange={layout.registerSaveControl}
          readOnly={!editable}
          saveSlot={layout.saveSlot}
        />

        {'limits' in row && (
          // A full-width line, so the limits and their sources do not look
          // like part of the last link (owner review of #664, round 2)
          <NotesSeparator />
        )}
        {'limits' in row && (
          <NutrientFacts
            nutrient={row}
            parentName={parent ? displayName(parent) : null}
          />
        )}

        {row.origin === 'household' && (
          <section className="space-y-2">
            <h2 className="text-sm font-medium">
              {t('reference.compareHeading')}
            </h2>
            <ReferenceCompare row={row} />
            {canEdit && restoreButton(t('reference.restore'))}
          </section>
        )}

        {row.origin === 'own' && canEdit && (
          <DeleteButton
            trigger={
              <>
                <Trash2 />
                {t('common.delete')}
              </>
            }
            buttonClassName="w-full"
            dialogTitle={t(`settings.${section}.deleteTitle`)}
            dialogDescription={t(`settings.${section}.deleteBody`, {
              name: displayName(row),
            })}
            onDelete={async () => {
              if (kind === 'nutrient') await own.deleteNutrient(row.ref)
              else await own.deleteEffect(row.ref)
              goBack()
            }}
          />
        )}
      </div>
    </div>
  )
}
