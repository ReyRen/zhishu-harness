import { expect, it } from 'vitest'
import { desktopUpdateVerifiesCodeSignature } from '../src/update-channel.ts'

it('verifies downloaded publishers unless an unsigned package opts out', () => {
  expect(desktopUpdateVerifiesCodeSignature({ dshDesktopUpdateChannel: 'nightly' })).toBe(true)
  expect(desktopUpdateVerifiesCodeSignature({ dshDesktopVerifyUpdateSignature: false })).toBe(false)
  expect(desktopUpdateVerifiesCodeSignature({ dshDesktopVerifyUpdateSignature: true })).toBe(true)
  expect(() => desktopUpdateVerifiesCodeSignature({ dshDesktopVerifyUpdateSignature: 'no' })).toThrow(/signature/u)
  expect(() => desktopUpdateVerifiesCodeSignature(null)).toThrow(/manifest/u)
})
