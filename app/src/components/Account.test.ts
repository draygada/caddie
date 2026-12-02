import { describe, expect, it } from 'vitest'

import { emailError, statusLine } from './Account'

describe('account screen (part 35)', () => {
  it('asks for a plausible email before sending anything', () => {
    expect(emailError('')).toBe('Enter your email')
    expect(emailError('   ')).toBe('Enter your email')
    expect(emailError('diego')).toBe('That does not look like an email')
    expect(emailError('a@b')).toBe('That does not look like an email')
    expect(emailError('a b@c.com')).toBe('That does not look like an email')
    expect(emailError(' a@b.co ')).toBeNull()
  })

  it('says how the backup is going in plain words', () => {
    const now = 1_000_000_000
    expect(statusLine('syncing', null, now)).toBe('Backing up')
    expect(statusLine('error', now - 5000, now)).toBe('Could not back up. It will try again.')
    expect(statusLine('idle', null, now)).toBe('Not backed up yet')
    expect(statusLine('idle', now - 20_000, now)).toBe('Backed up just now')
    expect(statusLine('idle', now - 5 * 60_000, now)).toBe('Backed up 5 minutes ago')
    expect(statusLine('idle', now - 60_000, now)).toBe('Backed up 1 minute ago')
    expect(statusLine('idle', now - 3 * 3_600_000, now)).toBe('Backed up 3 hours ago')
    expect(statusLine('idle', now - 30 * 3_600_000, now)).toBe('Backed up more than a day ago')
  })
})
