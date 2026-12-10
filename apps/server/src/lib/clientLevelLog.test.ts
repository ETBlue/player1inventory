import { describe, expect, it } from 'vitest'
import { CLIENT_LEVEL_LOG_WINDOW_MS, createClientLevelLog } from './clientLevelLog.js'

// The client level log (design
// docs/global/pwa/2026-12-10-client-version-check-design.md, D6).

function setup() {
  const lines: string[] = []
  let time = 1_000
  const log = createClientLevelLog({ print: (line) => lines.push(line), now: () => time })
  return {
    lines,
    log,
    advance(ms: number) {
      time += ms
    },
  }
}

describe('createClientLevelLog', () => {
  it('prints nothing during the first hour', () => {
    const { lines, log, advance } = setup()
    log.note('http', 1, false)
    advance(CLIENT_LEVEL_LOG_WINDOW_MS - 1)
    log.note('http', 1, false)
    expect(lines).toEqual([])
  })

  it('prints one line per via and level when the hour ends, then starts again', () => {
    const { lines, log, advance } = setup()
    // Given an hour with requests at two levels and a socket
    log.note('http', 1, false)
    log.note('http', 1, false)
    log.note('http', 0, true)
    log.note('ws', 1, false)

    // When the first request after the hour arrives
    advance(CLIENT_LEVEL_LOG_WINDOW_MS)
    log.note('http', 1, false)

    // Then the old hour is printed, sorted, with no personal data
    expect(lines).toEqual([
      'client-api-level via=http level=0 requests=1 refused=1',
      'client-api-level via=http level=1 requests=2 refused=0',
      'client-api-level via=ws level=1 requests=1 refused=0',
    ])

    // And the next hour counts only the new request
    advance(CLIENT_LEVEL_LOG_WINDOW_MS)
    log.note('http', 1, false)
    expect(lines.slice(3)).toEqual(['client-api-level via=http level=1 requests=1 refused=0'])
  })
})
