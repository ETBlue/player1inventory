import type { Locator, Page } from '@playwright/test'
import { withSteps } from '../step'

export class RecipesPage {
  readonly page: Page

  constructor(page: Page) {
    this.page = page
    withSteps(this)
  }

  async navigateTo() {
    // /settings/household/recipes uses parent layout route src/routes/settings/household/recipes.tsx
    await this.page.goto('/settings/household/recipes')
  }

  async clickNewRecipe() {
    // "New Recipe" button in toolbar (src/routes/settings/household/recipes/index.tsx:33)
    await this.page.getByRole('button', { name: /new recipe/i }).click()
  }

  async fillRecipeName(name: string) {
    // Name input in NewRecipeDialog: label "Name" linked to id="new-recipe-name"
    // (src/components/recipe/NewRecipeDialog/NewRecipeDialog.tsx)
    await this.page.getByLabel('Name', { exact: true }).fill(name)
  }

  async clickSave() {
    // Submit button in NewRecipeDialog renders as <Button>New Recipe</Button>
    // (src/components/recipe/NewRecipeDialog/NewRecipeDialog.tsx)
    await this.page.getByRole('button', { name: 'New Recipe' }).click()
  }

  getRecipeCard(name: string): Locator {
    // RecipeCard link text (src/components/recipe/RecipeCard/index.tsx:19)
    return this.page.getByRole('link', { name })
  }

  async clickDeleteRecipe(name: string) {
    // buttonAriaLabel='Delete "${recipe.name}"' on trash DeleteButton (src/components/recipe/RecipeCard/index.tsx:38)
    await this.page.getByRole('button', { name: `Delete "${name}"` }).click()
  }

  async confirmDelete() {
    // AlertDialog confirm — DeleteButton confirmLabel defaults to 'Delete'
    // Scope to alertdialog to avoid strict-mode conflict with the trigger button
    await this.page
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Delete' })
      .click()
  }
}
