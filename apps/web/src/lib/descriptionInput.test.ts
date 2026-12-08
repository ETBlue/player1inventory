import { describe, expect, it } from 'vitest'
import { descriptionVar } from './descriptionInput'

describe('descriptionVar', () => {
  it('sends nothing when the update does not name description', () => {
    expect(descriptionVar({ name: 'Costco' })).toEqual({})
  })

  it('sends the text when the update names one', () => {
    expect(descriptionVar({ description: 'Bulk store' })).toEqual({
      description: 'Bulk store',
    })
  })

  it('sends null for a cleared field, so the server clears it', () => {
    expect(descriptionVar({ description: undefined })).toEqual({
      description: null,
    })
  })
})
