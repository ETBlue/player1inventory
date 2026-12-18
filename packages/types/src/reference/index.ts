// The built-in nutrient and effect data and its rules (catalog templates
// design 2026-12-10, section 10.2). One export line per file.
//
// `sources.ts` is NOT exported: its short constant names (`FDC`, `pubmed`)
// would crowd the package's one namespace. Import it by path inside the
// package.
export * from './aliases'
export * from './effective'
export * from './effects'
export * from './nutrientEffects'
export * from './nutrients'
export * from './shippedKeys'
export * from './sourceLinks'
export * from './types'
export * from './version'
