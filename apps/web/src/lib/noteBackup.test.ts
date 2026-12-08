import { describe, expect, it } from 'vitest'
import { usableBackupNote } from './noteBackup'

const GOOD = {
  locationId: 'loc-a',
  targetKey: 'vendor:v1',
  text: '  Use the coupon\r\n',
  updatedAt: '2026-12-01T10:00:00.000Z',
}

describe('usableBackupNote', () => {
  it('keeps a good row, cleaned, with its time', () => {
    expect(usableBackupNote(GOOD)).toEqual({
      locationId: 'loc-a',
      targetKey: 'vendor:v1',
      text: 'Use the coupon',
      updatedAt: new Date('2026-12-01T10:00:00.000Z'),
    })
  })

  it('keeps a row with no time (the import time is used)', () => {
    const { updatedAt: _u, ...noTime } = GOOD
    expect(usableBackupNote(noTime)?.updatedAt).toBeUndefined()
  })

  it.each([
    ['no location', { ...GOOD, locationId: undefined }],
    ['no key', { ...GOOD, targetKey: undefined }],
    ['no text', { ...GOOD, text: undefined }],
    ['a key that cannot be read', { ...GOOD, targetKey: 'nonsense' }],
    ['a blank text', { ...GOOD, text: '  \n ' }],
    ['a text over 1000', { ...GOOD, text: 'x'.repeat(1001) }],
    ['a time that is not a time', { ...GOOD, updatedAt: 'not a time' }],
    ['a time that is a number', { ...GOOD, updatedAt: 12 }],
  ])('skips a row with %s', (_what, row) => {
    expect(usableBackupNote(row)).toBeNull()
  })

  it('keeps a text of exactly 1000', () => {
    expect(usableBackupNote({ ...GOOD, text: 'x'.repeat(1000) })).not.toBeNull()
  })
})
