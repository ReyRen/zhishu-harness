/** Build exact-host releases without replacing archives used by older profiles. */
import { createHash, randomUUID } from 'node:crypto'
import { mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { create, extract } from 'tar'

/** Deliberately independent of the checkout version. A new Host needs a new review. */
export const reviewedDshVersion = '0.4.1-alpha.1'

const releases = [{
  name: '@zhishu/dsh-paper-reader', source: '1.6.0', version: '1.6.1-zhishu.1',
  sha256: 'a49ab42c06cea2874eed354e46be6d64d80d7fc85e5f2e080011aa4bfa210adc',
}, {
  name: 'dsh-dify-migrator', source: '0.4.0-zhishu.1', version: '0.4.0-zhishu.2',
  sha256: '97fafd9351988db2d5db5e8798b9807ff97e77297439cf21d5ff56d32b2a932f',
}]

/**
 * Keep the compiler's bundle and the reader's tool API intact. The reader uses the
 * current layout, workspace and sidebar owners in place of the retired client-runtime.
 * @param {string} tarballsDir - Directory containing the two pinned source archives.
 * @returns {Promise<void>} Resolves after writing both distinct releases.
 */
export async function prepareReviewedPlugins(tarballsDir) {
  for (const { name, source, version, sha256 } of releases) {
    const basename = name.replace(/^@/u, '').replace('/', '-')
    const original = join(tarballsDir, `${basename}-${source}.tgz`)
    const bytes = await readFile(original)
    if (createHash('sha256').update(bytes).digest('hex') !== sha256) {
      throw new Error(`Unreviewed plugin archive: ${name}@${source}`)
    }
    const stage = await mkdtemp(join(tmpdir(), 'zhishu-plugin-'))
    const target = join(tarballsDir, `${basename}-${version}.tgz`)
    const temporary = `${target}.${randomUUID()}.tmp`
    try {
      await extract({ file: original, cwd: stage })
      const root = join(stage, 'package')
      const path = join(root, 'package.json')
      const manifest = JSON.parse(await readFile(path, 'utf8'))
      if (manifest.name !== name || manifest.version !== source) throw new Error(`Unexpected plugin manifest: ${name}`)
      manifest.version = version
      if (name === '@zhishu/dsh-paper-reader') {
        manifest.peerDependencies['@deepseek-ai/dsh-tools'] = reviewedDshVersion
        manifest.dsh.client.inject = manifest.dsh.client.inject.flatMap(id => id === '@deepseek-ai/dsh-client-runtime'
          ? ['@deepseek-ai/dsh-client-ui-layout', '@deepseek-ai/dsh-client-ui-workspace', '@deepseek-ai/dsh-client-ui-sidebar-right']
          : [id])
      } else {
        manifest.engines.dsh = reviewedDshVersion
      }
      await writeFile(path, JSON.stringify(manifest, null, 2) + '\n')
      const files = (await readdir(root, { recursive: true })).map(file => 'package/' + file.replaceAll('\\', '/')).sort()
      await create({ file: temporary, cwd: stage, gzip: true, portable: true, noDirRecurse: true, mtime: new Date(0) },
        ['package', ...files])
      await rename(temporary, target)
    } finally {
      await rm(temporary, { force: true })
      await rm(stage, { recursive: true, force: true })
    }
  }
}
