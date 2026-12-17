// The version of the template's item nutrients and the built-in nutrient
// limits. It is a hash of both, kept here and NOT in the template chunk, so
// the app can tell at start that nothing changed without loading the
// template (`hooks/useTemplateNutrientSync.ts`). When the template's
// nutrients or a built-in limit change, `templateNutrientsVersion.test.ts`
// fails and prints the new value to put here.
export const TEMPLATE_NUTRIENTS_VERSION = 'cdd89b74'
