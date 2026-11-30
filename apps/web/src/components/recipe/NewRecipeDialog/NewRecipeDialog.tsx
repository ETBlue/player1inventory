import { useNavigate } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LocalizedNameField } from '@/components/shared/LocalizedNameField'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogMain,
  DialogTitle,
} from '@/components/ui/dialog'
import { useAppLanguage } from '@/hooks/useDisplayName'
import { useCreateRecipe } from '@/hooks/useRecipes'
import {
  nameFieldText,
  namesFromField,
  withNameFieldText,
} from '@/lib/nameField'
import { showSaveError } from '@/lib/saveError'
import type { Recipe } from '@/types'

interface NewRecipeDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  initialName?: string
  onSuccess?: (recipe: Recipe) => void
}

export function NewRecipeDialog({
  open,
  onOpenChange,
  initialName = '',
  onSuccess,
}: NewRecipeDialogProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const createRecipe = useCreateRecipe()
  const language = useAppLanguage()
  const [name, setName] = useState(initialName)

  const nameError = !name.trim() ? t('validation.required') : undefined

  const resetForm = () => setName(initialName)

  const handleClose = () => {
    onOpenChange(false)
    resetForm()
  }

  const handleSubmit = async () => {
    if (nameError || createRecipe.isPending) return
    let recipe: Awaited<ReturnType<typeof createRecipe.mutateAsync>>
    try {
      // The typed name is stored under the app language (catalog names,
      // plan task F.2), not guessed from the text
      recipe = await createRecipe.mutateAsync({
        name: name.trim(),
        names: namesFromField(name, language),
      })
    } catch (err) {
      // The dialog stays open with the name, so the user can try again.
      // Before, this was an unhandled rejection with nothing on screen.
      showSaveError(err)
      return
    }
    if (!recipe) return
    handleClose()
    if (onSuccess) {
      onSuccess(recipe)
    } else {
      navigate({
        to: '/settings/household/recipes/$id',
        params: { id: recipe.id },
      })
    }
  }

  // Sync name when initialName changes (e.g. user triggers dialog from search)
  useEffect(() => {
    setName(initialName)
  }, [initialName])

  return (
    <Dialog open={open} onOpenChange={(v) => !v && handleClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('settings.recipes.newButton')}</DialogTitle>
        </DialogHeader>
        <DialogMain>
          {/* The app-language field only, no fold (decision D3) */}
          <LocalizedNameField
            id="new-recipe-name"
            label={t('common.nameLabel')}
            value={withNameFieldText({}, language, name)}
            onChange={(next) => setName(nameFieldText(next, language))}
            fold={false}
            autoFocus
            inputClassName="capitalize"
            onKeyDown={(e) =>
              e.key === 'Enter' &&
              !nameError &&
              !createRecipe.isPending &&
              handleSubmit()
            }
            error={nameError}
          />
        </DialogMain>
        <DialogFooter>
          <Button variant="neutral-outline" onClick={handleClose}>
            {t('common.cancel')}
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={!!nameError || createRecipe.isPending}
            isLoading={createRecipe.isPending}
          >
            {t('settings.recipes.newButton')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
