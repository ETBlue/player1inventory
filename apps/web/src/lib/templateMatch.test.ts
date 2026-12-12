import { describe, expect, it } from 'vitest'
import { templateMatchKey } from './templateMatch'

// The one match rule of "Add from template" and the "Missing names" page
// (catalog templates design 6.4; plan PR T1a, task T1a.5).

describe('templateMatchKey', () => {
  it('drops a leading emoji, so "‼️Omega-6" matches "omega-6"', () => {
    expect(templateMatchKey('‼️Omega-6')).toBe(templateMatchKey('omega-6'))
    expect(templateMatchKey('‼️Omega-6')).toBe('omega-6')
  })

  it('drops a run of emoji and symbols, with spaces between them', () => {
    expect(templateMatchKey('⚠️ ⭐ Rice')).toBe('rice')
    expect(templateMatchKey('★Milk')).toBe('milk')
  })

  it('ignores case and the spaces at both ends', () => {
    expect(templateMatchKey('  Household ')).toBe('household')
    expect(templateMatchKey('HOUSEHOLD')).toBe(templateMatchKey('household'))
  })

  it('keeps the inner spaces, the text after the start and Han text', () => {
    expect(templateMatchKey('Bottled  Water')).toBe('bottled  water')
    expect(templateMatchKey('Omega-6 ‼️')).toBe('omega-6 ‼️')
    expect(templateMatchKey('  家庭日用 ')).toBe('家庭日用')
  })

  it('keeps a leading digit or percent: they are part of the name', () => {
    expect(templateMatchKey('75% Alcohol')).toBe('75% alcohol')
    expect(templateMatchKey('4號電池')).toBe('4號電池')
  })

  it('gives an empty key for a name of only symbols', () => {
    expect(templateMatchKey(' ‼️ ')).toBe('')
  })
})
