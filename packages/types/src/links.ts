import { normalizeText, textLength } from './longText'

// ── Links (catalog templates design 2026-12-10, sections 5.1 and 5.2) ──
//
// One link shape for every entity that has links: `{ url, kind?, title? }`. The kind
// lists, one per entity, live in ONE place, `LINK_KINDS`. The server
// (`linksForWrite`, apps/server/src/lib/links.ts), the web forms and the
// backups all read it.
//
// The rules (`checkLinks`):
//
// | Rule | Refusal reason |
// |---|---|
// | `https://` only, and a host | `LINK_URL_INVALID` |
// | at most 2000 characters per URL | `LINK_URL_INVALID` |
// | at most 10 links per row | `LINKS_TOO_MANY` |
// | `kind` is one of the entity's kinds; required on a vendor and a cart | `LINK_KIND_INVALID` |
// | `title` at most 100 code points | `LINK_TITLE_TOO_LONG` (the link is KEPT, without its title) |
//
// The URL and the kind are trimmed. An empty URL is dropped. A repeated URL is
// dropped (the first one is kept). The order is kept.
//
// The title (plan PR L1b, owner request 2026-12-11) is optional text a person
// writes about one link, shown above the link kind. It goes through the text
// rule of descriptions (`normalizeText`: line ends made `\n`, trimmed), and a
// blank title is no title. Its limit is 100 code points, like a name: it is a
// short label, not a description (those take 1000).
//
// `kind` is plain text, never a GraphQL enum, so an old web bundle does not
// fail on a kind it does not know (design 5.1.2). Every reader shows an
// unknown kind as a plain link: `linkLabel` gives its host name.

/**
 * One stored link. `kind` is absent when the person did not give one; `title`
 * is absent when the link has none.
 */
// A `type`, not an `interface`: Prisma's `Json` input needs an index
// signature, which only a type alias gets for free.
export type Link = {
  url: string
  kind?: string
  title?: string
}

/** A link as a write sends it: any field may be missing or `null`. */
export interface LinkInputLike {
  url?: string | null
  kind?: string | null
  title?: string | null
}

/**
 * The source kinds: where a fact about a food or a nutrient comes from. Each
 * is read from the URL's host by `linkKindOf`, so a person never types one.
 * `other` is any host not in the table.
 */
export const SOURCE_LINK_KINDS = [
  'wikidata',
  'fooddata-central',
  'tfda',
  'open-food-facts',
  'foodb',
  'phenol-explorer',
  'pubmed',
  'doi',
  'eu',
  'efsa',
  'other',
] as const

/**
 * The vendor kinds (also the cart kinds). NOT read from the host: one domain
 * often holds a chain's website, its online shop and its store list, so the
 * person says which is which. `map` is the place of ONE store on a map service
 * (vendor links design 2026-12-17, section 3); a chain's store finder stays
 * `store-list`.
 */
export const VENDOR_LINK_KINDS = ['website', 'online-shop', 'store-list', 'map'] as const

/**
 * The kinds the server takes but the web form does not offer yet (vendor
 * links design 2026-12-17, 3.3). This package is shared, and a release often
 * puts the web live before the server: a web that sent `map` to an older
 * server would get `LINK_KIND_INVALID` for the whole save. So `LinksField`
 * leaves these out of its dropdown until release W; plan PR V2a deletes this
 * list. A link that already has one of these kinds still shows it.
 */
export const LINK_KINDS_NOT_OFFERED: readonly string[] = ['map']

/**
 * The entities with links. `cart` is a shop cart (one location and one vendor);
 * it uses the vendor kinds. The phase 3 rows (nutrients, effects, the links
 * between them and an item's nutrients) are listed now, so the PR that adds
 * their models only adds a writer.
 */
export type LinkEntity = 'item' | 'vendor' | 'cart' | 'nutrient' | 'effect' | 'nutrientEffect' | 'itemNutrient'

/** The allowed kinds of each entity (design 5.1, the first table). */
export const LINK_KINDS: Record<LinkEntity, readonly string[]> = {
  item: SOURCE_LINK_KINDS,
  vendor: VENDOR_LINK_KINDS,
  cart: VENDOR_LINK_KINDS,
  nutrient: SOURCE_LINK_KINDS,
  effect: SOURCE_LINK_KINDS,
  nutrientEffect: SOURCE_LINK_KINDS,
  itemNutrient: SOURCE_LINK_KINDS,
}

/** The entities whose links MUST name a kind. The others read it from the host. */
export const LINK_KIND_REQUIRED: Record<LinkEntity, boolean> = {
  item: false,
  vendor: true,
  cart: true,
  nutrient: false,
  effect: false,
  nutrientEffect: false,
  itemNutrient: false,
}

export const LINK_URL_MAX_LENGTH = 2000
export const LINKS_MAX = 10
/** The longest link title, in Unicode code points (plan PR L1b). */
export const LINK_TITLE_MAX_LENGTH = 100

export const LINK_URL_INVALID = 'LINK_URL_INVALID'
export const LINKS_TOO_MANY = 'LINKS_TOO_MANY'
export const LINK_KIND_INVALID = 'LINK_KIND_INVALID'
export const LINK_TITLE_TOO_LONG = 'LINK_TITLE_TOO_LONG'
export type LinkProblemReason =
  | typeof LINK_URL_INVALID
  | typeof LINKS_TOO_MANY
  | typeof LINK_KIND_INVALID
  | typeof LINK_TITLE_TOO_LONG

// The host table (design 5.1). Exact hosts only, except Open Food Facts,
// which has one host per country (`tw.openfoodfacts.org`, …).
const HOST_KINDS: Record<string, string> = {
  'www.wikidata.org': 'wikidata',
  'fdc.nal.usda.gov': 'fooddata-central',
  'consumer.fda.gov.tw': 'tfda',
  'www.fda.gov.tw': 'tfda',
  'world.openfoodfacts.org': 'open-food-facts',
  'foodb.ca': 'foodb',
  'phenol-explorer.eu': 'phenol-explorer',
  'pubmed.ncbi.nlm.nih.gov': 'pubmed',
  'pmc.ncbi.nlm.nih.gov': 'pubmed',
  'www.ncbi.nlm.nih.gov': 'pubmed',
  'doi.org': 'doi',
  'eur-lex.europa.eu': 'eu',
  'food.ec.europa.eu': 'eu',
  'ec.europa.eu': 'eu',
  'www.efsa.europa.eu': 'efsa',
  'efsa.onlinelibrary.wiley.com': 'efsa',
}

/** How a source kind is shown. A proper name: the same in every language. */
const SOURCE_KIND_NAMES: Record<string, string> = {
  wikidata: 'Wikidata',
  'fooddata-central': 'FoodData Central',
  tfda: 'TFDA',
  'open-food-facts': 'Open Food Facts',
  foodb: 'FooDB',
  'phenol-explorer': 'Phenol-Explorer',
  pubmed: 'PubMed',
  doi: 'DOI',
  eu: 'EU',
  efsa: 'EFSA',
}

/** The lower-case host of a URL, or `null` when the text is not a URL. */
export function linkHost(url: string): string | null {
  try {
    const host = new URL(url.trim()).hostname
    return host === '' ? null : host.toLowerCase()
  } catch {
    return null
  }
}

/**
 * The source kind read from the URL's host. Any host not in the table, and a
 * text that is not a URL, is `other`. The scheme does not matter here:
 * `checkLinks` refuses a non-`https` link on its own.
 */
export function linkKindOf(url: string): string {
  const host = linkHost(url)
  if (host === null) return 'other'
  if (host === 'openfoodfacts.org' || host.endsWith('.openfoodfacts.org')) return 'open-food-facts'
  return HOST_KINDS[host] ?? 'other'
}

/** The kind of a stored link: the given one, else the one read from the host. */
export function kindOfLink(link: LinkInputLike): string {
  const given = link.kind?.trim()
  return given ? given : linkKindOf(link.url ?? '')
}

/**
 * How a link is shown, when its kind is a SOURCE kind: the source's name
 * ("Wikidata", "PubMed"). Every other link shows its host name: kind `other`,
 * a kind this code does not know (a newer server added it; design 5.1.2,
 * rule 3), and the vendor kinds, which the web translates itself (an i18n key
 * per kind) and passes here only as the fallback. Never throws.
 */
export function linkLabel(link: LinkInputLike): string {
  const kind = kindOfLink(link)
  const name = Object.prototype.hasOwnProperty.call(SOURCE_KIND_NAMES, kind) ? SOURCE_KIND_NAMES[kind] : undefined
  if (name !== undefined) return name
  const url = (link.url ?? '').trim()
  return linkHost(url) ?? url
}

/**
 * The compare key of a link address (vendor links design 2026-12-17, 4.2):
 * `new URL(url.trim()).href`. It lower-cases the scheme and the host and drops
 * a default port. It keeps the path, the query and a trailing slash as they
 * are, because two pages can differ only there. A text that is not a URL is
 * its own key, trimmed. One link suggestion is kept per vendor and key.
 */
export function linkUrlKey(url: string): string {
  const trimmed = url.trim()
  try {
    return new URL(trimmed).href
  } catch {
    return trimmed
  }
}

// A Google country domain: `com`, `com.<cc>`, `co.<cc>` or `<cc>` (design 3.2).
const GOOGLE_TLD = '(?:com|com\\.[a-z]{2}|co\\.[a-z]{2}|[a-z]{2})'
const MAPS_GOOGLE_HOST = new RegExp(`^maps\\.google\\.${GOOGLE_TLD}$`)
const GOOGLE_HOST = new RegExp(`^(?:www\\.)?google\\.${GOOGLE_TLD}$`)
/** The hosts whose every page is a map. */
const MAP_HOSTS = new Set(['maps.app.goo.gl', 'openstreetmap.org', 'www.openstreetmap.org', 'osm.org', 'maps.apple.com'])

/** True when the path is `/maps` or starts with `/maps/`. */
function isMapsPath(path: string): boolean {
  return path === '/maps' || path.startsWith('/maps/')
}

/**
 * True when `url` is on a map service (vendor links design 2026-12-17, 3.2):
 * Google Maps (and its short links), OpenStreetMap, Apple Maps. Only a hint
 * for the web form, which picks the `map` kind for the person; the server
 * never checks the host of a `map` link.
 */
export function isMapUrl(url: string): boolean {
  let parsed: URL
  try {
    parsed = new URL(url.trim())
  } catch {
    return false
  }
  const host = parsed.hostname.toLowerCase()
  if (MAP_HOSTS.has(host) || MAPS_GOOGLE_HOST.test(host)) return true
  if (host === 'goo.gl' || GOOGLE_HOST.test(host)) return isMapsPath(parsed.pathname)
  return false
}

/** True when `url` is an `https://` URL with a host, at most 2000 characters. */
export function isLinkUrl(url: string): boolean {
  if (url.length > LINK_URL_MAX_LENGTH) return false
  if (!/^https:\/\//i.test(url)) return false
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' && parsed.hostname !== ''
  } catch {
    return false
  }
}

/**
 * One link that broke a rule, and why. Every reason drops the link, except
 * `LINK_TITLE_TOO_LONG`: that link is in `links`, without its title.
 */
export interface LinkProblem {
  /** The position in the input list. */
  index: number
  url: string
  reason: LinkProblemReason
}

export interface CheckLinksOptions {
  entity: LinkEntity
  /**
   * Keep a kind that is not in `LINK_KINDS[entity]`, as text. For a client
   * that is OLDER than the data it reads (design 5.1.2, rules 4 and 5). The
   * server never passes it: it checks every kind against its own list.
   * A vendor or cart link with NO kind is refused either way.
   */
  keepUnknownKinds?: boolean
}

export interface CheckedLinks {
  /** The links to store, in input order. At most `LINKS_MAX`. */
  links: Link[]
  /**
   * The links that broke a rule, in input order. A caller that refuses
   * (a direct write) throws on the first one. A caller that drops (an import,
   * a backup) stores `links` and counts these. When there are more than
   * `LINKS_MAX` good links, every link after the tenth is a `LINKS_TOO_MANY`
   * problem. A `LINK_TITLE_TOO_LONG` link is still in `links`, without its
   * title: an import keeps the link and loses only the title.
   */
  problems: LinkProblem[]
}

/**
 * The pure part of the link check, shared by the server and the web. Never
 * throws. An empty URL and a repeated URL are dropped without a problem: they
 * are not mistakes, only noise.
 */
export function checkLinks(
  input: readonly LinkInputLike[] | null | undefined,
  { entity, keepUnknownKinds = false }: CheckLinksOptions,
): CheckedLinks {
  const kinds = LINK_KINDS[entity]
  const kindRequired = LINK_KIND_REQUIRED[entity]
  const links: Link[] = []
  const problems: LinkProblem[] = []
  const seen = new Set<string>()
  ;(input ?? []).forEach((raw, index) => {
    const url = (raw.url ?? '').trim()
    if (url === '') return
    if (seen.has(url)) return
    if (!isLinkUrl(url)) {
      problems.push({ index, url, reason: LINK_URL_INVALID })
      return
    }
    const kind = raw.kind?.trim() || undefined
    if (kind === undefined ? kindRequired : !kinds.includes(kind) && !keepUnknownKinds) {
      problems.push({ index, url, reason: LINK_KIND_INVALID })
      return
    }
    seen.add(url)
    if (links.length >= LINKS_MAX) {
      problems.push({ index, url, reason: LINKS_TOO_MANY })
      return
    }
    const link: Link = kind === undefined ? { url } : { url, kind }
    const title = normalizeText(raw.title)
    if (title !== null) {
      if (textLength(title) > LINK_TITLE_MAX_LENGTH) problems.push({ index, url, reason: LINK_TITLE_TOO_LONG })
      else link.title = title
    }
    links.push(link)
  })
  return { links, problems }
}

/**
 * The URL of the first link whose kind (given, or read from the host) is
 * `wikidata`, else `null`. The item mirror: `Item.wikidataUrl` holds it for
 * old web bundles (design 5.3, step S1).
 */
export function firstWikidataUrl(links: readonly LinkInputLike[]): string | null {
  for (const link of links) {
    if (kindOfLink(link) === 'wikidata') return (link.url ?? '').trim()
  }
  return null
}

/**
 * The thrown error of a LOCAL write (Dexie) whose list breaks a rule: the
 * twin of the server's `BAD_USER_INPUT` with the same `reason`. The web forms
 * check the links first, so a person should not see it.
 */
export class LinksInvalidError extends Error {
  readonly reason: LinkProblemReason
  readonly index: number
  constructor(problem: LinkProblem) {
    super(`Link ${problem.index + 1} was refused: ${problem.reason}.`)
    this.name = 'LinksInvalidError'
    this.reason = problem.reason
    this.index = problem.index
  }
}

/**
 * A stored list of links read back as a list. A value that is not a list of
 * `{ url }` objects (hand-edited data, an old Dexie row) reads as no links,
 * item by item. Shared by the server (the `links` column) and the web (Dexie
 * rows and backup files, plan PR L2). A `kind` or `title` that is not a
 * non-empty string reads as absent.
 */
export function storedLinksOf(value: unknown): Link[] {
  if (!Array.isArray(value)) return []
  const out: Link[] = []
  for (const entry of value) {
    if (entry === null || typeof entry !== 'object') continue
    const { url, kind, title } = entry as { url?: unknown; kind?: unknown; title?: unknown }
    if (typeof url !== 'string') continue
    const link: Link = typeof kind === 'string' && kind !== '' ? { url, kind } : { url }
    // The title (plan PR L1b): a non-empty string, else absent.
    if (typeof title === 'string' && title !== '') link.title = title
    out.push(link)
  }
  return out
}

/**
 * The item list after a write that sends ONLY `wikidataUrl` (an old web
 * bundle, an old local caller; design 5.3, step S1):
 *
 * | `wikidataUrl` | The list |
 * |---|---|
 * | a valid URL | the Wikidata entries replaced by this one link, at the place of the first one (else at the end); the other links stay |
 * | `null`, blank or not a valid link | the list without its Wikidata entries |
 *
 * A list already full of other links (10) has no room: the URL then stays in
 * the mirror column only. The server (`itemLinksForWrite`) and the local
 * writers (`apps/web/src/db/operations.ts`) both call this.
 *
 * Titles (plan PR L1b): an old bundle knows nothing of titles, and it sends
 * the same `wikidataUrl` back on every save. So the other links keep their
 * titles, and the new Wikidata link keeps the title of a stored link with the
 * SAME URL. A changed URL starts with no title: the old title was about the
 * old page.
 */
export function linksWithWikidataUrl(current: readonly Link[], wikidataUrl: string | null): Link[] {
  const url = (wikidataUrl ?? '').trim()
  const isWikidata = (link: Link) => kindOfLink(link) === 'wikidata'
  // The links that stay: every link that is not a Wikidata link, and not the
  // new URL itself (one URL is stored once).
  const keeps = (link: Link) => !isWikidata(link) && link.url !== url
  const others = current.filter(keeps)
  if (url === '' || !isLinkUrl(url)) return current.filter((link) => !isWikidata(link))
  if (others.length >= LINKS_MAX) return others
  const at = current.findIndex(isWikidata)
  // The place of the first old Wikidata link, counted among the links that stay.
  const place = at === -1 ? others.length : current.slice(0, at).filter(keeps).length
  const title = current.find((link) => link.url === url)?.title
  const link: Link = title === undefined ? { url } : { url, title }
  return [...others.slice(0, place), link, ...others.slice(place)]
}
