// The template suggestion index (catalog names, plan task P.1; design
// *Template suggestions*, decisions D6 and D16).
//
// While a person types a name, the name field lists the template entries of
// the SAME kind whose names contain the text, in any language
// (`namesInclude`). An item name field gets item templates only, so an item
// named "Snacks" is never offered the tag "Snacks".
//
// The index is built once, when this module loads, from `data/template.ts`.
// `suggest` returns the same entry objects every time.
//
// A pick does not change the field here: the caller fills its form from the
// entry (`templateFill`, template fill form). So each entry carries the whole
// template row.
import {
  type TemplateItem,
  type TemplateTag,
  type TemplateTagType,
  type TemplateVendor,
  templateItems,
  templateTags,
  templateTagTypes,
  templateVendors,
} from '@/data/template'
import {
  type LocalizedNames,
  NAME_LANGUAGES,
  type NameLanguage,
  namesInclude,
} from '@/types'

/** The kinds of name field that get suggestions (design *Which name fields get it*) */
export type TemplateKind = 'item' | 'tag' | 'tagType' | 'vendor'

interface TemplateRowOf {
  item: TemplateItem
  tag: TemplateTag
  tagType: TemplateTagType
  vendor: TemplateVendor
}

/** One suggestion: a template row of one kind, with its two names */
export type TemplateSuggestion<K extends TemplateKind = TemplateKind> = {
  [P in K]: {
    kind: P
    key: string
    names: Required<LocalizedNames>
    template: TemplateRowOf[P]
  }
}[K]

function entries<K extends TemplateKind>(
  kind: K,
  rows: readonly TemplateRowOf[K][],
): readonly TemplateSuggestion<K>[] {
  return rows.map(
    (template) =>
      ({
        kind,
        key: template.key,
        names: template.names,
        template,
      }) as TemplateSuggestion<K>,
  )
}

// Built once
const INDEX: { [K in TemplateKind]: readonly TemplateSuggestion<K>[] } = {
  item: entries('item', templateItems),
  tag: entries('tag', templateTags),
  tagType: entries('tagType', templateTagTypes),
  vendor: entries('vendor', templateVendors),
}

/**
 * The template entries of `kind` whose names contain `text` (any language,
 * any case, spaces at the ends ignored), in template order. Nothing for an
 * empty text.
 */
export function suggest<K extends TemplateKind>(
  kind: K,
  text: string,
): TemplateSuggestion<K>[] {
  const query = text.trim()
  if (query === '') return []
  return INDEX[kind].filter((entry) => namesInclude(entry.names, query))
}

/**
 * A row's text: the app-language name, then the other name, for example
 * "牛奶 · Milk". This is the one place a second name is shown next to the
 * first: the person must see what they would apply. A name that is the
 * same in both languages ("IKEA") shows once.
 */
export function suggestionText(
  names: Required<LocalizedNames>,
  language: NameLanguage,
): string {
  const ordered = [
    names[language],
    ...NAME_LANGUAGES.filter((lang) => lang !== language).map(
      (lang) => names[lang],
    ),
  ]
  return [...new Set(ordered)].join(' · ')
}
