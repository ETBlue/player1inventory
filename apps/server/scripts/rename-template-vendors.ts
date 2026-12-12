// Renames the store rows of ONE household to the official template names
// (catalog templates plan PR T1a, owner decision 2026-12-12, option B). A
// person runs it by hand, with the owner's consent; no test or deploy does.
//
//   VENDOR_RENAME_DATABASE_URL=… pnpm --filter server rename:vendors <householdId>
//       Dry run (the default): prints every row it would change (id, old and
//       new `names` and `name`) and every row it skips, with the reason.
//       Writes nothing.
//   … rename:vendors <householdId> --apply
//       Writes the plan in ONE transaction, `names` and the mirror `name`
//       together, and writes the undo file `vendor-rename-<household>-<time>.json`
//       in the current folder (the old and new values of each changed row).
//   … rename:vendors <householdId> --undo <file>
//       Restores the old values of the undo file, in one transaction, but only
//       on rows that still hold exactly what --apply wrote.
//
// The rule (which rows, which languages) is in `vendorRename.ts`.
//
// Safety:
// - The database URL comes ONLY from VENDOR_RENAME_DATABASE_URL. This script
//   does not read `apps/server/.env` (that names the DEV database), so a
//   forgotten variable stops the run instead of writing to the wrong place.
// - No message prints the URL or a host.
// - Every read and write is scoped to the given household.
// - No activity row: `updateVendor` writes none either. No live event: the
//   script runs outside the server, so open tabs show the new names after
//   their next refetch (or a reload).
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { PrismaClient } from '@prisma/client'
import {
  type Command,
  parseCommand,
  planUndo,
  planVendorRename,
  type RenamePlan,
  type UndoEntry,
  USAGE,
} from './vendorRename.js'

const URL_VAR = 'VENDOR_RENAME_DATABASE_URL'

function show(plan: RenamePlan): string {
  if (plan.kind === 'rename') {
    return [
      `RENAME ${plan.id} (${plan.store})`,
      `  old: ${JSON.stringify(plan.old)}`,
      `  new: ${JSON.stringify(plan.new)}`,
    ].join('\n')
  }
  const stores = plan.stores ? ` [${plan.stores.join(', ')}]` : ''
  return `SKIP   ${plan.id} ${plan.reason}${stores}: ${JSON.stringify(plan.current)}`
}

async function run(command: Command, prisma: PrismaClient): Promise<void> {
  const household = await prisma.household.findUnique({
    where: { id: command.householdId },
    select: { id: true },
  })
  if (!household) throw new Error(`No household with id ${command.householdId}`)

  if (command.mode === 'undo') {
    const entries = JSON.parse(readFileSync(command.file, 'utf8')) as UndoEntry[]
    await prisma.$transaction(async (tx) => {
      for (const entry of entries) {
        const row = await tx.vendor.findFirst({
          where: { id: entry.id, householdId: command.householdId },
          select: { id: true, name: true, names: true },
        })
        const verdict = planUndo(entry, row ?? undefined)
        console.log(`${verdict.toUpperCase()} ${entry.id}`)
        if (verdict !== 'restore') continue
        await tx.vendor.update({
          where: { id: entry.id },
          data: { name: entry.old.name, names: entry.old.names },
        })
      }
    })
    console.log(`Undo done: ${entries.length} entries read.`)
    return
  }

  const plan = async (db: Pick<PrismaClient, 'vendor'>) => {
    const rows = await db.vendor.findMany({
      where: { householdId: command.householdId },
      select: { id: true, name: true, names: true },
      orderBy: { id: 'asc' },
    })
    return rows.map((row) => planVendorRename(row))
  }

  if (command.mode === 'dry-run') {
    const plans = await plan(prisma)
    for (const p of plans) console.log(show(p))
    const renames = plans.filter((p) => p.kind === 'rename').length
    console.log(
      `\nDry run: ${renames} to rename, ${plans.length - renames} skipped. Nothing was written. Add --apply to write.`,
    )
    return
  }

  // --apply: read and write in ONE transaction, so the plan is the one written
  const undo: UndoEntry[] = await prisma.$transaction(async (tx) => {
    const plans = await plan(tx)
    const entries: UndoEntry[] = []
    for (const p of plans) {
      console.log(show(p))
      if (p.kind !== 'rename') continue
      await tx.vendor.update({
        where: { id: p.id },
        data: { name: p.new.name, names: p.new.names },
      })
      entries.push({ id: p.id, old: p.old, new: p.new })
    }
    return entries
  })
  const file = `vendor-rename-${command.householdId}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`
  const json = JSON.stringify(undo, null, 2)
  writeFileSync(file, `${json}\n`)
  console.log(`\nApplied: ${undo.length} renamed. Undo file: ${file}`)
  console.log(json)
}

async function main(): Promise<void> {
  const command = parseCommand(process.argv.slice(2))
  const url = process.env[URL_VAR]
  if (!url) throw new Error(`${URL_VAR} is not set.\n${USAGE}`)
  const prisma = new PrismaClient({ datasources: { db: { url } } })
  try {
    await run(command, prisma)
  } finally {
    await prisma.$disconnect()
  }
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href

if (isMain) {
  main().catch((error: unknown) => {
    // A Prisma error message can hold the host: print only its name and code
    const name = error instanceof Error ? error.name : 'Error'
    const code = (error as { code?: unknown }).code
    const known = error instanceof Error && error.message.startsWith('Usage')
    const ownMessage =
      error instanceof Error &&
      (known ||
        error.message.startsWith('No household') ||
        error.message.startsWith(URL_VAR))
    console.error(
      ownMessage ? (error as Error).message : `${name}${code ? ` ${String(code)}` : ''}`,
    )
    process.exit(1)
  })
}
