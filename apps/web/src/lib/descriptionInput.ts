// The `description` variable of a cloud update (notes design 2026-12-07, D3;
// notes plan task 5.3).
//
// The server reads the argument with `descriptionForWrite`
// (`apps/server/src/lib/longText.ts`):
//
// | The variable | The server |
// |---|---|
// | absent | keeps the stored description |
// | `null` or blank | clears it |
// | text | stores the cleaned text; over 1000 code points is `TEXT_TOO_LONG` |
//
// So the key is sent only when the update NAMES `description`. An update
// that sets it to `undefined` on purpose (a cleared form field) sends `null`,
// which clears. An update that does not name it sends nothing, so an edit of
// another field never clears a description.
export function descriptionVar(updates: object): {
  description?: string | null
} {
  if (!('description' in updates)) return {}
  const value = (updates as { description?: string | null }).description
  return { description: value ?? null }
}
