import { Link } from '@tanstack/react-router'
import { ChefHat, ChevronDown, Pencil, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useDisplayName } from '@/hooks/useDisplayName'
import type { Item, Recipe } from '@/types'

interface RecipeFilterDropdownProps {
  recipes: Recipe[]
  selectedIds: string[]
  onToggle: (id: string) => void
  onClear: () => void
  items?: Item[]
  showManageLink?: boolean
  /**
   * Turns the trigger off, so the menu cannot open. `AddShelfDialog` uses it
   * for a "Not consumable" shelf: recipes hold consumable items only (shelf
   * consumable decision C20). Pass `describedBy` with it, so the off button
   * names the note that says why.
   */
  disabled?: boolean
  /** The id of the note that says why the trigger is off. */
  describedBy?: string | undefined
}

export function RecipeFilterDropdown({
  recipes,
  selectedIds,
  onToggle,
  onClear,
  items,
  showManageLink = true,
  disabled = false,
  describedBy,
}: RecipeFilterDropdownProps) {
  const { t } = useTranslation()
  const displayName = useDisplayName()

  return (
    <DropdownMenu modal={false}>
      {/* On the Radix trigger, not on the Button: the trigger passes it to
          the button, and the Button's own \`disabled\` alone did not stop
          the menu from opening in a test */}
      <DropdownMenuTrigger asChild disabled={disabled}>
        <Button
          variant={selectedIds.length > 0 ? 'neutral' : 'neutral-ghost'}
          size="xs"
          className="gap-1"
          aria-describedby={describedBy}
        >
          <ChefHat />
          {t('settings.recipes.label')}
          {selectedIds.length > 0 && (
            <span className="text-xs font-semibold">{selectedIds.length}</span>
          )}
          <ChevronDown />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {recipes.map((recipe) => {
          const count = items
            ? items.filter((item) =>
                recipe.items.some((ri) => ri.itemId === item.id),
              ).length
            : undefined
          return (
            <DropdownMenuCheckboxItem
              key={recipe.id}
              checked={selectedIds.includes(recipe.id)}
              onCheckedChange={() => onToggle(recipe.id)}
              onSelect={(e) => e.preventDefault()}
            >
              <div className="flex items-center justify-between w-full">
                <span className="capitalize">{displayName(recipe)}</span>
                {count !== undefined && (
                  <span className="text-foreground-muted text-xs ml-2">
                    ({count})
                  </span>
                )}
              </div>
            </DropdownMenuCheckboxItem>
          )
        })}
        {selectedIds.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={onClear}>
              <X className="h-4 w-4" />
              <span className="text-xs">{t('common.clear')}</span>
            </DropdownMenuItem>
          </>
        )}
        {showManageLink && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link
                to="/settings/household/recipes"
                className="flex items-center gap-1.5"
              >
                <Pencil className="h-4 w-4" />
                <span>{t('settings.recipes.manage')}</span>
              </Link>
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
