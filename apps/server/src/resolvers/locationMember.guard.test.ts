import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// Every `locationMember.` call outside `lib/authz.ts` (sub-locations plan PR
// S1, task S1.6; design 3.2, risk R1).
//
// A sub-location has no member rows: every role on it is the role on its top
// location, and only the helpers in `lib/authz.ts` read a role that way. A
// new direct read of `locationMember` by a location's own id would refuse
// everyone at a sub-location, or (worse) a list that skipped the top would
// show the wrong locations. So each call outside `authz.ts` must be listed
// here, in ONE of two lists, with a reason. A new call fails the test until a
// person decides which list it belongs in (or moves it into a helper).
//
// Built like `lastCheckedWriters.guard.test.ts`: the source is read as text,
// and each call is named `<file> › <function> #<n>`.

/** Writes of member rows. Each one writes on a TOP location only. */
const writesOnTop: Record<string, string> = {
  'lib/household.ts › createFirstLocation #1': 'the organizer row of the first location, a top location',
  'lib/handover.ts › removeFromHousehold #1':
    "deletes a removed person's rows; rows exist only on top locations",
  'lib/handover.ts › handOverDeletedAccount #1': "deletes a deleted account's rows; rows exist only on top locations",
  'lib/e2eHouseholds.ts › e2eAddHouseholdMemberHandler #1': 'E2E only: the role rows a test names, on top locations',
  'resolvers/invite.resolver.ts › joinHousehold #1': "deletes the joiner's old rows in the household",
  'resolvers/invite.resolver.ts › joinHousehold #2':
    'the invite roles; the read before it keeps top locations only (`parentId: null`)',
  'resolvers/import.resolver.ts › createImportedLocation #1':
    'the importer as organizer, only when `newLocationData` made a top location',
  'resolvers/location.resolver.ts › createLocation #1':
    'the creator as organizer, only when `newLocationData` made a top location',
  'resolvers/location.resolver.ts › deleteLocation #2':
    'N3: copies the deleted top location to each child that became a top location',
  'resolvers/location.resolver.ts › moveLocation #1': 'N4: a demotion deletes the moved top location\'s own rows',
  'resolvers/location.resolver.ts › moveLocation #2': 'Q47: a promotion writes the rows of the new top location',
  'resolvers/location.resolver.ts › setLocationRole #1': 'after `requireTopLocation` under the lock',
  'resolvers/location.resolver.ts › removeLocationRole #1': 'after `requireTopLocation` under the lock',
  'resolvers/location.resolver.ts › leaveLocation #1': 'after `requireTopLocation` under the lock',
}

/** Reads of member rows that are about a TOP location on purpose. */
const readsTopOnPurpose: Record<string, string> = {
  'resolvers/location.resolver.ts › peopleOfLocation #1':
    "reads the rows of the location's top through `treeLocations` (design 4.6)",
  'resolvers/location.resolver.ts › roleOfPerson #1':
    'the target\'s role on a location that `requireTopLocation` already proved is a top location',
  'resolvers/location.resolver.ts › peopleOfTop #1': 'the people of a top location id (moveLocation)',
  'resolvers/location.resolver.ts › deleteLocation #1':
    'the rows of a deleted TOP location, read before the delete (N3)',
  'resolvers/household.resolver.ts › peopleWithLocationRole #1':
    'which household members hold any role in the household; rows exist only on top locations',
}

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** Every `.ts` source file under `src/`, except tests, fakes, generated code and authz.ts. */
function sourceFiles(dir = SRC): string[] {
  const out: string[] = []
  for (const name of readdirSync(dir)) {
    const full = resolve(dir, name)
    if (statSync(full).isDirectory()) {
      if (name === 'test' || name === 'generated') continue
      out.push(...sourceFiles(full))
      continue
    }
    if (!name.endsWith('.ts') || name.endsWith('.test.ts')) continue
    const file = relative(SRC, full)
    if (file === 'lib/authz.ts') continue
    out.push(file)
  }
  return out.sort()
}

const CALL = /\blocationMember\s*\.\s*\w+\s*\(/
const FUNCTION_START = [
  /^\s*(?:export\s+)?(?:async\s+)?function\s+(\w+)/,
  /^\s*(\w+):\s*async\s*\(/,
  /^\s*(?:export\s+)?const\s+(\w+)\s*=\s*async\b/,
]

type Found = { name: string; where: string }

function findCalls(): Found[] {
  const found: Found[] = []
  for (const file of sourceFiles()) {
    const lines = readFileSync(resolve(SRC, file), 'utf8').split('\n')
    const countByFunction = new Map<string, number>()
    let current = '(top level)'
    lines.forEach((line, index) => {
      for (const start of FUNCTION_START) {
        const match = start.exec(line)
        if (match?.[1]) {
          current = match[1]
          break
        }
      }
      const trimmed = line.trim()
      if (trimmed.startsWith('//') || trimmed.startsWith('*')) return
      if (!CALL.test(line)) return
      const n = (countByFunction.get(current) ?? 0) + 1
      countByFunction.set(current, n)
      found.push({ name: `${file} › ${current} #${n}`, where: `${file}:${index + 1}` })
    })
  }
  return found
}

describe('every locationMember call outside authz.ts is listed', () => {
  const found = findCalls()

  it('finds the calls at all (control)', () => {
    expect(found.length).toBeGreaterThan(10)
  })

  it('every call is in one of the two lists', () => {
    const unlisted = found
      .filter((c) => !(c.name in writesOnTop) && !(c.name in readsTopOnPurpose))
      .map((c) => `${c.name} (${c.where})`)
    expect(
      unlisted,
      'move the call into a helper in lib/authz.ts, or add it to writesOnTop or readsTopOnPurpose with a reason',
    ).toEqual([])
  })

  it('no entry is in both lists', () => {
    expect(Object.keys(writesOnTop).filter((name) => name in readsTopOnPurpose)).toEqual([])
  })

  it('every listed entry still matches a call', () => {
    const names = new Set(found.map((c) => c.name))
    const stale = [...Object.keys(writesOnTop), ...Object.keys(readsTopOnPurpose)].filter(
      (name) => !names.has(name),
    )
    expect(stale).toEqual([])
  })
})
