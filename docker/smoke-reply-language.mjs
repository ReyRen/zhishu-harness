/** Optional local inference check. Run after building, outside the offline Docker tests. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { Context } from '@deepseek-ai/cordis'
import { loadOverlayPatches } from '../packages/boot/app-boot/lib/index.js'
import { createScope } from '../packages/core/scope/lib/index.js'
import SystemPrompt, { renderContextSnapshot, renderPrompt } from '../packages/core/system-prompt/lib/index.js'
import * as Persona from '../packages/preset/persona/lib/index.js'
import PersistedSessionDataService from '../packages/session/session-data-persisted/lib/index.js'
import SessionProjectionRegistry from '../packages/session/session-projection/lib/index.js'
import * as ReplyLanguage from '../overlay/reply-language/index.js'

const [port, model] = process.argv.slice(2)
if (!/^[1-9]\d{0,4}$/u.test(port) || Number(port) > 65535 || !model?.trim()) {
  throw new Error('Usage: node docker/smoke-reply-language.mjs LOCAL_PORT MODEL')
}

const ctx = new Context()
try {
  await ctx.use(PersistedSessionDataService)
  await ctx.use(SessionProjectionRegistry)
  await ctx.use(SystemPrompt)
  await ctx.use(ReplyLanguage)
  ctx.systemPrompt.variable('model', () => model)

  async function ask(preset, question) {
    const file = new URL(`../packages/bundle/web-app/presets/${preset}.patch.yml`, import.meta.url)
    const [patch] = loadOverlayPatches('reply-language', fileURLToPath(file))
    const persona = patch.insert[0].config.plugins.find(plugin => plugin.id === 'persona')
    const agent = { session: { header: {} } }
    const scope = createScope(ctx, agent)
    await scope.ctx.use(Persona, persona.config)
    const assembly = await ctx.systemPrompt.assemble({ agent, scope: agent })
    const reminder = renderContextSnapshot(assembly)
    assert.match(reminder, /用简体中文回答/u)
    const messages = [
      { role: 'system', content: renderPrompt(assembly) },
      { role: 'user', content: question },
      { role: 'user', content: `<system-reminder>\n${reminder}\n</system-reminder>` },
    ]
    const response = await fetch(`http://127.0.0.1:${port}/v1/chat/completions`, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(45_000),
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model, messages, max_tokens: 128, temperature: 0, stream: false }),
    })
    assert.equal(response.status, 200, 'local model request failed')
    const [choice] = (await response.json()).choices
    assert.equal(choice.finish_reason, 'stop', 'expected a complete final answer')
    return choice.message.content.trim()
  }

  const question = '晴朗的白天，天空通常是什么颜色？请只回答一个颜色词。'
  const color = await ask('ptc', question)
  assert.match(color, /蓝/u)
  assert.doesNotMatch(color, /[a-z]/iu)
  assert.match(await ask('chat', question + '请只用一个英文单词回答。'), /^blue[.!]?$/iu)
  const fixture = new URL('./tests/expected/weknora-context.json', import.meta.url)
  const passage = JSON.parse(readFileSync(fixture, 'utf8')).passages[0]
  ctx.systemPrompt.context({ name: 'knowledge:selected', order: 220, text: passage.content, required: true })
  const answer = await ask('standard', '根据资料，备份保留多久？请用一句话回答。')
  assert.match(answer, /(?:30|三十)\s*天/u)
  console.log('Reply language passed for Chinese, requested English and English knowledge evidence.')
} finally {
  await ctx.fiber.dispose()
}
