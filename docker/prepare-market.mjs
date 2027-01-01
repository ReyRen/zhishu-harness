/** Prepare the container's immutable registry using the Desktop package metadata writer. Run with tsx. */
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { marketStoragePackages, pluginMarketPackages, seedPluginMarketStorage, tarballMarketPackages, workbenchMarketPackages } from '../apps/desktop/src/plugin-market.ts'
import { prepareOfflineDependencies } from '../market-registry/prepare-offline-dependencies.mjs'
import { prepareMindWorkbench } from '../market-registry/prepare-mind-workbench.mjs'
import { prepareReviewedPlugins } from '../market-registry/prepare-reviewed-plugins.mjs'
import { prepareVisualWorkflow } from '../market-registry/prepare-visual-workflow.mjs'
import { prepareWorkflowRuntime } from '../market-registry/prepare-workflow-runtime.mjs'
import { evaluatePluginCompatibility, pluginCompatibilityWarning } from '../packages/boot/app-boot/lib/index.js'

const source = resolve(import.meta.dirname, '../market-registry')
const output = resolve(process.argv[2])
const staging = mkdtempSync(join(tmpdir(), 'dsh-market-prepare-'))
try {
  const versions = new Set()
  for (const filename of readdirSync(join(source, 'tarballs')).sort()) {
    if (!filename.endsWith('.tgz')) continue
    const packed = join(source, 'tarballs', filename)
    const result = spawnSync('tar', ['-xOf', packed, 'package/package.json'], {
      encoding: 'utf8', timeout: 10_000, maxBuffer: 1024 * 1024,
    })
    if (result.error || result.status !== 0) throw new Error(`Cannot read bundled package ${filename}`, { cause: result.error })
    const { name, version } = JSON.parse(result.stdout)
    if (typeof name !== 'string' || !/^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/u.test(name)
      || typeof version !== 'string' || !/^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?(?:\+[a-zA-Z0-9.-]+)?$/u.test(version)) {
      throw new Error(`Invalid package name/version in ${filename}`)
    }
    const key = `${name}@${version}`
    if (versions.has(key)) throw new Error(`Duplicate bundled package ${key}`)
    versions.add(key)
    const alias = join(staging, `${name.replace(/^@/u, '').replaceAll('/', '-')}-${version}.tgz`)
    mkdirSync(dirname(alias), { recursive: true })
    copyFileSync(packed, alias)
  }
  await prepareReviewedPlugins(staging)
  await prepareMindWorkbench(staging)
  await prepareVisualWorkflow(staging, { allowDownload: true })
  await prepareOfflineDependencies({ lockPath: join(source, 'offline-dependencies.lock.json'), tarballsDir: staging,
    cacheDir: process.env.DSH_MARKET_CACHE })
  await prepareWorkflowRuntime(staging)
  const catalog = [...pluginMarketPackages(join(source, 'plugins.json')), ...workbenchMarketPackages(join(source, 'workbenches.json'))]
  const packages = marketStoragePackages(tarballMarketPackages(staging), catalog)
  for (const item of catalog) {
    const filename = `${item.name.replace(/^@/u, '').replaceAll('/', '-')}-${item.version}.tgz`
    const result = spawnSync('tar', ['-xOf', join(staging, filename), 'package/package.json'], {
      encoding: 'utf8', timeout: 30_000, maxBuffer: 1024 * 1024,
    })
    if (result.error || result.status !== 0) throw new Error(`Missing catalog tarball: ${filename}`, { cause: result.error })
    const manifest = JSON.parse(result.stdout)
    if (manifest.name !== item.name || manifest.version !== item.version) throw new Error(`Wrong catalog package in ${filename}`)
    const issue = evaluatePluginCompatibility(manifest)
    if (issue) throw new Error(pluginCompatibilityWarning(issue))
  }
  mkdirSync(output, { recursive: true })
  seedPluginMarketStorage(join(output, 'storage'), staging, packages)
  copyFileSync(join(source, 'plugins.json'), join(output, 'plugins.json'))
  copyFileSync(join(source, 'workbenches.json'), join(output, 'workbenches.json'))
  console.log(`Prepared offline registry: ${packages.length} package versions`)
} finally {
  rmSync(staging, { recursive: true, force: true })
}
