/** Exercise the Host's prompt registry with ordinary and complete preset personas. */
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { Context } from '@deepseek-ai/cordis'
import { loadOverlayPatches } from '../../packages/boot/app-boot/lib/index.js'
import { createScope } from '../../packages/core/scope/lib/index.js'
import SystemPrompt, { renderContextSections, renderPrompt } from '../../packages/core/system-prompt/lib/index.js'
import * as Persona from '../../packages/preset/persona/lib/index.js'
import PersistedSessionDataService from '../../packages/session/session-data-persisted/lib/index.js'
import SessionProjectionRegistry from '../../packages/session/session-projection/lib/index.js'
import * as ReplyLanguage from '../../overlay/reply-language/index.js'

const presets = new URL('../../packages/bundle/web-app/presets/', import.meta.url)

function insertedRow(url) {
  const [patch] = loadOverlayPatches('reply-language', fileURLToPath(url))
  return patch.insert[0]
}

async function host(t) {
  const ctx = new Context()
  t.after(() => ctx.fiber.dispose())
  await ctx.use(PersistedSessionDataService)
  await ctx.use(SessionProjectionRegistry)
  await ctx.use(SystemPrompt)
  return ctx
}

for (const file of readdirSync(presets).filter(path => path.endsWith('.patch.yml'))) {
  test(`the platform patch contributes once alongside the shipped ${file} persona`, async t => {
    const row = insertedRow(new URL('../../overlay/reply-language/cordis.patch.yml', import.meta.url))
    assert.equal(row.name, new URL('../../overlay/reply-language/index.js', import.meta.url).href)
    const preset = insertedRow(new URL(file, presets))
    const persona = preset.config.plugins.find(plugin => plugin.id === 'persona')
    const ctx = await host(t)
    await ctx.use(ReplyLanguage)
    ctx.systemPrompt.variable('model', () => 'test-model')
    const agent = { session: { header: {} } }
    const scope = createScope(ctx, agent)
    await scope.ctx.use(Persona, persona.config)
    const assembly = await ctx.systemPrompt.assemble({ agent, scope: agent })
    assert.ok(renderPrompt(assembly).includes(persona.config.prefix.replace('{{model}}', 'test-model')))
    assert.equal(renderContextSections(assembly).filter(section => section.name === 'zhishu:reply-language').length, 1)
  })
}

test('a complete chat persona keeps the language preference when it suppresses optional context', async t => {
  const ctx = await host(t)
  await ctx.use(ReplyLanguage)
  ctx.systemPrompt.context({ name: 'optional', order: 100, text: 'Workspace' })
  const agent = { session: { header: {} } }
  const scope = createScope(ctx, agent)
  const prefix = 'You are a helpful assistant.'
  await scope.ctx.use(Persona, { prefix, complete: true, includeRuntimeContext: false })
  const request = { agent, scope: agent }
  const assembly = await ctx.systemPrompt.assemble(request)
  assert.equal(renderPrompt(assembly), prefix)
  const sections = renderContextSections(assembly)
  assert.deepEqual(sections.map(section => section.name), ['zhishu:reply-language'])
  assert.match(sections[0].text, /用户本轮提问的语言/u)
  assert.match(sections[0].text, /中文提问时，用简体中文回答/u)
  assert.match(sections[0].text, /回复语言、翻译目标和输出格式优先/u)
  assert.match(sections[0].text, /代码、命令、标识符和引文/u)
  assert.deepEqual(renderContextSections(ctx.systemPrompt.refreshContext(assembly, request)), sections)
})

test('language guidance follows selected evidence and leaves the configured persona and tools intact', async t => {
  const ctx = await host(t)
  const agent = { session: { header: {} } }
  const scope = createScope(ctx, agent)
  await scope.ctx.use(Persona, { prefix: 'You are a coding agent.', suffix: 'Use short paragraphs.' })
  ctx.systemPrompt.tools(() => ({ schemas: [{ name: 'search', description: 'Search', parameters: {} }] }))
  let evidence = ''
  ctx.systemPrompt.context({ name: 'knowledge:selected', order: 220, required: true, text: () => evidence })
  const request = { agent, scope: agent }
  const original = await ctx.systemPrompt.assemble(request)
  const fiber = await ctx.use(ReplyLanguage)
  const assembled = await ctx.systemPrompt.assemble(request)
  assert.equal(renderPrompt(assembled), renderPrompt(original))
  assert.deepEqual(assembled.tools, original.tools)
  const sections = renderContextSections(assembled)
  assert.deepEqual(sections.map(section => section.name), ['zhishu:reply-language'])
  evidence = 'Backups are retained for 30 days.'
  const refreshed = ctx.systemPrompt.refreshContext(assembled, request)
  assert.deepEqual(renderContextSections(refreshed), [{ name: 'knowledge:selected', text: evidence }, ...sections])
  evidence = ''
  assert.deepEqual(renderContextSections(await ctx.systemPrompt.assemble(request)), sections)
  await fiber.dispose()
  assert.deepEqual(renderContextSections(await ctx.systemPrompt.assemble(request)), [])
})

test('subagents and requests without a conversation agent get no reply preference', async t => {
  const ctx = await host(t)
  await ctx.use(ReplyLanguage)
  const agent = { session: { header: { origin: 'subagent' } } }
  assert.deepEqual(renderContextSections(await ctx.systemPrompt.assemble({ agent })), [])
  assert.deepEqual(renderContextSections(await ctx.systemPrompt.assemble()), [])
})
