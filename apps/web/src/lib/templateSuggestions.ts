// The template suggestion index (catalog names, plan task P.1; design
// *Template suggestions*, decisions D6 and D16).
//
// While a person types a name, the name field lists the template entries of
// the SAME kind whose names contain the text, in any language
// (`namesInclude`). An item name field gets item templates only, so an item
// named "Snacks" is never offered the tag "Snacks".
//
// The tag and tag type entries are built once, when this module loads, from
// `data/template/tags.ts` (in the main bundle). The item and store entries
// are built once, when the template is loaded (`lib/templateLoader.ts`,
// catalog templates plan PR T1a): until then `suggest` gives none for them.
// A component that shows suggestions calls `useTemplate()`, so it renders
// again when the template arrives. `suggest` returns the same entry objects
// every time.
//
// A pick does not change the field here: the caller fills its form from the
// entry (`templateFill`, template fill form). So each entry carries the whole
// template row.
import { templateTags, templateTagTypes } from '@/data/template/tags'
import type {
  TemplateItem,
  TemplateTag,
  TemplateTagType,
  TemplateVendor,
} from '@/data/template/types'
import {
  type LocalizedNames,
  NAME_LANGUAGES,
  type NameLanguage,
  namesInclude,
} from '@/types'
import { loadedTemplate, type Template } from './templateLoader'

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

// Built once each: the tags now, the items and stores with the template
const TAG_INDEX = {
  tag: entries('tag', templateTags),
  tagType: entries('tagType', templateTagTypes),
}

let loadedIndex:
  | {
      template: Template
      item: readonly TemplateSuggestion<'item'>[]
      vendor: readonly TemplateSuggestion<'vendor'>[]
    }
  | undefined

function indexOf<K extends TemplateKind>(
  kind: K,
): readonly TemplateSuggestion<K>[] {
  if (kind === 'tag' || kind === 'tagType') {
    return TAG_INDEX[
      kind as 'tag' | 'tagType'
    ] as readonly TemplateSuggestion<K>[]
  }
  const template = loadedTemplate()
  if (!template) return []
  if (loadedIndex?.template !== template) {
    loadedIndex = {
      template,
      item: entries('item', template.templateItems),
      vendor: entries('vendor', template.templateVendors),
    }
  }
  return loadedIndex[
    kind as 'item' | 'vendor'
  ] as readonly TemplateSuggestion<K>[]
}

/**
 * The template entries of `kind` whose names contain `text` (any language,
 * any case, spaces at the ends ignored), in template order. Nothing for an
 * empty text. No item or store rows until the template is loaded.
 */
export function suggest<K extends TemplateKind>(
  kind: K,
  text: string,
): TemplateSuggestion<K>[] {
  const query = text.trim()
  if (query === '') return []
  return indexOf(kind).filter((entry) => namesInclude(entry.names, query))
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
