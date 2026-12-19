import type { ApolloClient } from '@apollo/client'
import { describe, expect, it, vi } from 'vitest'
import * as template from '@/data/template'
import { callArgs, defined } from '@/test/narrow'
import {
  type HouseholdCatalog,
  planTemplateAdd,
  runTemplatePlanCloud,
} from './addFromTemplate'

const must = <T>(value: T | undefined): T => defined(value, 'a row')

// The cloud path sends the plan through the existing imports (design 7.3).
// A fake client records each call: the operation name and the variables.
function fakeClient() {
  const mutate = vi.fn(async (_options: unknown) => ({ data: {} }))
  return { client: { mutate } as unknown as ApolloClient, mutate }
}

type Call = { name: string; variables: Record<string, unknown[]> }

function callsOf(mutate: ReturnType<typeof fakeClient>['mutate']): Call[] {
  return mutate.mock.calls.map((_, index) => {
    const [options] = callArgs(mutate.mock, index) as [
      {
        mutation: { definitions: { name?: { value: string } }[] }
        variables: never
      },
    ]
    return {
      name: must(options.mutation.definitions[0]?.name).value,
      variables: options.variables,
    }
  })
}

const household: HouseholdCatalog = {
  items: [],
  tags: [],
  tagTypes: [],
  // The household's own PX Mart, with no links yet
  vendors: [{ id: 'my-px', names: { tw: '全聯福利中心' }, links: [] }],
}

describe('runTemplatePlanCloud', () => {
  it('user can add from the template in cloud through the imports, in order', async () => {
    // Given rice and milk, PX Mart (the household has it) and Costco (new),
    // stocked at the cloud location "loc-garage"
    const plan = planTemplateAdd(template, household, {
      itemKeys: ['rice', 'milk'],
      vendorKeys: ['px-mart', 'costco'],
      stockAt: 'loc-garage',
      language: 'en',
    })
    const { client, mutate } = fakeClient()

    // When the plan runs
    await runTemplatePlanCloud(client, plan)

    // Then the imports go in the order of design 7.3, and PX Mart gets the
    // template links through updateVendor
    const calls = callsOf(mutate)
    expect(calls.map((c) => c.name)).toEqual([
      'BulkCreateTagTypes',
      'BulkCreateTags',
      'BulkCreateVendors',
      'UpdateVendor',
      'BulkCreateItems',
      'BulkCreateItemStocks',
    ])
    const update = must(calls[3]).variables as unknown as {
      id: string
      links: { url: string }[]
    }
    expect(update.id).toBe('my-px')
    expect(update.links.length).toBeGreaterThan(0)

    // And the items carry the client ids, tags, stores and both names
    const sentItems = must(must(calls[4]).variables.items) as {
      id: string
      vendorIds: string[]
      names: { lang: string; value: string }[]
    }[]
    expect(sentItems.map((i) => i.id)).toEqual(plan.items.map((i) => i.id))
    expect(must(sentItems[0]).vendorIds).toContain('my-px')
    expect(must(sentItems[0]).names).toHaveLength(2)

    // And each stock row is at the location given, with nothing on hand
    const stocks = must(must(calls[5]).variables.itemStocks) as {
      itemId: string
      locationId: string
      packedQuantity: number
      unpackedQuantity: number
      isActive: boolean
    }[]
    expect(stocks).toHaveLength(2)
    for (const stock of stocks) {
      expect(stock.locationId).toBe('loc-garage')
      expect(stock.packedQuantity).toBe(0)
      expect(stock.unpackedQuantity).toBe(0)
      expect(stock.isActive).toBe(true)
    }
  })

  it('user can add from the template in cloud without stock, and no stock import is sent', async () => {
    const plan = planTemplateAdd(template, household, {
      itemKeys: ['rice'],
      vendorKeys: [],
      language: 'en',
    })
    const { client, mutate } = fakeClient()
    await runTemplatePlanCloud(client, plan)
    expect(callsOf(mutate).map((c) => c.name)).not.toContain(
      'BulkCreateItemStocks',
    )
  })

  it('user can add a general entry in cloud, and its description is sent', async () => {
    // Given canned food, a general entry with a description
    const plan = planTemplateAdd(template, household, {
      itemKeys: ['canned-food'],
      vendorKeys: [],
      language: 'tw',
    })
    const { client, mutate } = fakeClient()

    // When the plan runs
    await runTemplatePlanCloud(client, plan)

    // Then the item import carries the TW description
    const call = must(callsOf(mutate).find((c) => c.name === 'BulkCreateItems'))
    const sent = must(call.variables.items) as { description?: string }[]
    expect(must(sent[0]).description).toMatch(/^換成你常買的罐頭/)
  })

  it('sends at most 50 rows a call', async () => {
    const plan = planTemplateAdd(template, household, {
      itemKeys: template.templateItems.map((item) => item.key),
      vendorKeys: [],
      language: 'en',
    })
    expect(plan.items.length).toBeGreaterThan(50)
    const { client, mutate } = fakeClient()
    const progress: number[] = []
    await runTemplatePlanCloud(client, plan, {
      onProgress: (done) => progress.push(done),
    })
    const itemCalls = callsOf(mutate).filter(
      (c) => c.name === 'BulkCreateItems',
    )
    expect(itemCalls.length).toBe(Math.ceil(plan.items.length / 50))
    for (const call of itemCalls) {
      expect(must(call.variables.items).length).toBeLessThanOrEqual(50)
    }
    expect(progress[progress.length - 1]).toBe(mutate.mock.calls.length)
  })

  it('stops at the first failed import', async () => {
    const plan = planTemplateAdd(template, household, {
      itemKeys: ['rice'],
      vendorKeys: ['costco'],
      language: 'en',
    })
    const { client, mutate } = fakeClient()
    mutate.mockRejectedValueOnce(new Error('FORBIDDEN'))
    await expect(runTemplatePlanCloud(client, plan)).rejects.toThrow(
      'FORBIDDEN',
    )
    expect(mutate).toHaveBeenCalledTimes(1)
  })
})
