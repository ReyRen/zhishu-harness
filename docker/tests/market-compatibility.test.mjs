/** Exercise the pinned archives with the current Host's version check, bundle loader and tool registry. */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { Context } from '@deepseek-ai/cordis'
import { extract } from 'tar'
import { evaluatePluginCompatibility, getDshRuntimeVersion, loadProfileDirectory } from '../../packages/boot/app-boot/lib/index.js'
import SystemPrompt, { renderPrompt } from '../../packages/core/system-prompt/lib/index.js'
import * as NativeToolRegistry from '../../packages/core/tool-registry-native/lib/index.js'
import ToolRuntime from '../../packages/core/tools/lib/index.js'
import PersistedSessionDataService from '../../packages/session/session-data-persisted/lib/index.js'
import SessionProjectionRegistry from '../../packages/session/session-projection/lib/index.js'
import { prepareMindWorkbench } from '../../market-registry/prepare-mind-workbench.mjs'
import { prepareReviewedPlugins, reviewedDshVersion } from '../../market-registry/prepare-reviewed-plugins.mjs'

const sources = fileURLToPath(new URL('../../market-registry/tarballs/', import.meta.url))
const packages = [
  ['@zhishu/dsh-paper-reader', '1.6.0', '1.6.1-zhishu.1'],
  ['dsh-dify-migrator', '0.4.0-zhishu.1', '0.4.0-zhishu.2'],
  ['dsh-mind-workbench', '1.0.16-zhishu.1', '1.0.16-zhishu.2'],
]

async function unpack(file, cwd) {
  await mkdir(cwd, { recursive: true })
  await extract({ file, cwd, strip: 1 })
  return JSON.parse(await readFile(join(cwd, 'package.json'), 'utf8'))
}

test('the reviewed versions load without exemptions and register working reader and canvas tools', async t => {
  assert.equal(getDshRuntimeVersion(), reviewedDshVersion)
  // Keep the fixture under the checkout so the plugins resolve this build's Host peers.
  const root = await mkdtemp(join(import.meta.dirname, '.market-test-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const profile = join(root, 'web')
  const modules = join(profile, 'node_modules')
  for (const file of ['zhishu-dsh-paper-reader-1.6.0.tgz', 'dsh-dify-migrator-0.4.0-zhishu.1.tgz', 'dsh-mind-workbench-1.0.15.tgz']) {
    await copyFile(join(sources, file), join(root, file))
  }
  await prepareReviewedPlugins(root)
  await prepareMindWorkbench(root)
  for (const [name, previous, version] of packages) {
    const base = name.replace(/^@/u, '').replace('/', '-')
    const old = await unpack(join(root, `${base}-${previous}.tgz`), join(root, 'previous/node_modules', name))
    assert.equal(evaluatePluginCompatibility(old)?.exempted, false, name)
    const manifest = await unpack(join(root, `${base}-${version}.tgz`), join(modules, name))
    assert.equal(manifest.version, version)
    assert.equal(evaluatePluginCompatibility(manifest), undefined, name)
    for (const other of ['0.4.1-alpha.2', '0.4.1', '0.5.0']) {
      assert.equal(evaluatePluginCompatibility(manifest, {}, other)?.exempted, false, `${name} on ${other}`)
    }
  }
  const bundles = packages.map(([name]) => name)
  const selection = JSON.stringify({ private: true, dsh: { profile: { bundles } } })
  await writeFile(join(root, 'previous/package.json'), selection)
  const previous = loadProfileDirectory('dsh', join(root, 'previous'), join(root, 'package.json'))
  assert.deepEqual(previous.layers, [])
  assert.deepEqual(previous.skippedBundles.map(layer => layer.packageName), bundles)
  await writeFile(join(profile, 'package.json'), selection)
  const loaded = loadProfileDirectory('dsh', profile, join(root, 'package.json'))
  assert.deepEqual(loaded.skippedBundles, [])
  assert.deepEqual(loaded.layers.map(layer => layer.packageName), bundles)
  await unpack(join(sources, 'typesafe-ai-sdk-0.6.0.tgz'), join(modules, '@typesafe-ai/sdk'))
  await unpack(join(sources, 'undici-8.10.2.tgz'), join(modules, 'undici'))
  const ctx = new Context()
  t.after(() => ctx.fiber.dispose())
  await ctx.use(PersistedSessionDataService)
  await ctx.use(SessionProjectionRegistry)
  await ctx.use(SystemPrompt)
  await ctx.use(ToolRuntime)
  await ctx.use(NativeToolRegistry)
  const routes = new Map()
  ctx.provide('connection', { fetch: { register(route) {
    routes.set(route.path, route)
    return () => routes.delete(route.path)
  } } })
  const reader = await import(pathToFileURL(join(modules, '@zhishu/dsh-paper-reader/dist/index.js')).href)
  const canvas = await import(pathToFileURL(join(modules, 'dsh-mind-workbench/dsh/index.js')).href)
  await ctx.use(reader, { dataDir: join(root, 'library') })
  await ctx.use(canvas, { root: join(root, 'canvas') })
  const library = await ctx.tools.get('list_papers').execute({})
  assert.equal(library.dataDir, join(root, 'library'))
  assert.ok(library.papers.length > 0)
  assert.match(await ctx.tools.get('mindmap_list').execute({}), /default/u)
  const response = await routes.get('/api/dsh-mind-workbench/session').fetch()
  assert.equal((await response.json()).documentId, 'default')
  const workflow = join(root, 'workflow')
  const archive = join(sources, '../sources/dsh-visual-workflow-3d35005.tgz')
  assert.equal(createHash('sha256').update(await readFile(archive)).digest('hex'),
    '2446bcbb9f1e7cef1fb4c6cc6b0f682536af4c165a0e050996d0182fd3d6c355')
  await unpack(archive, workflow)
  const { createChildPromptSetup } = await import(pathToFileURL(join(workflow, 'lib/agent/prompt-setup.js')).href)
  const prompts = createChildPromptSetup()
  const dispose = prompts.contribution(ctx)
  prompts.attach(ctx, { systemPrompt: '本节点只整理文献。' })
  const agent = { id: 'workflow-test', session: { header: {} } }
  assert.match(renderPrompt(await ctx.systemPrompt.assemble({ agent, scope: agent })), /本节点只整理文献/u)
  dispose()
  const { registerWfFinish } = await import(pathToFileURL(join(workflow, 'lib/tools/wf-finish/tool.js')).href)
  const unregister = registerWfFinish(ctx, { orchestrator: { wfFinish(caller, args) {
    assert.deepEqual(caller, { sessionId: agent.id, isChild: false })
    return { ok: true, runId: 'workflow-run', status: args.status }
  } } })
  assert.equal((await ctx.tools.get('wf_finish').execute({ status: 'completed' }, { agent })).ok, true)
  unregister()
  assert.equal(ctx.tools.get('wf_finish'), undefined)
  await writeFile(join(root, 'zhishu-dsh-paper-reader-1.6.0.tgz'), 'unexpected replacement')
  await assert.rejects(prepareReviewedPlugins(root), /Unreviewed plugin archive/u)
})
