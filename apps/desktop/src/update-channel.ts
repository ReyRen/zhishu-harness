/** Desktop update channel identifier shared across local settings, coordinator, and IPC. */
import type { DesktopUpdatePreferences } from './settings-file.ts'

/** Update channel identifier (`stable`, `develop` or `nightly`). */
export type DesktopUpdateChannel = DesktopUpdatePreferences['channel']

/**
 * Unsigned Windows packages opt out because they have no publisher certificate.
 * Older and signed manifests keep verification.
 * @param manifest Parsed application manifest.
 * @returns Whether the downloaded installer must match a publisher signature.
 */
export function desktopUpdateVerifiesCodeSignature(manifest: unknown): boolean {
  if (typeof manifest !== 'object' || manifest === null) throw new Error('desktop update: invalid application manifest')
  if (!('dshDesktopVerifyUpdateSignature' in manifest)) return true
  if (typeof manifest.dshDesktopVerifyUpdateSignature !== 'boolean') {
    throw new Error('desktop update: invalid packaged signature verification')
  }
  return manifest.dshDesktopVerifyUpdateSignature
}
