/** Validate default Web tools, real agent dispatch and credential isolation without external services. */
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { serviceOwner } from './services.mjs'

const directory = dirname(fileURLToPath(import.meta.url))
const repository = dirname(directory)
const root = await mkdtemp(join(tmpdir(), 'dsh-weknora-smoke-'))
const requests = []
const imageHandle = 'resource://Abcdef0000000000000000'
const imageBytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aW1cAAAAASUVORK5CYII=', 'base64')
let imageRevoked = false
const text = 'Backups are retained for 30 days.'
const chunk = { id: 'chunk-backups', knowledge_id: 'doc-backups', knowledge_title: 'Backup policy',
  chunk_index: 0, score: 0.95, content: text }
const backend = createServer((request, response) => {
  void (async () => {
    const url = new URL(request.url, 'http://localhost')
    let raw = ''
    for await (const part of request) raw += part
    const body = raw === '' ? undefined : JSON.parse(raw)
    let user = /^smoke-user-([ab])$/u.exec(request.headers['x-api-key'] ?? '')?.[1]
    const send = (status, data) => {
      response.writeHead(status, { 'content-type': 'application/json' })
      response.end(JSON.stringify(data))
    }
    if (url.pathname === '/api/v1/auth/platform-sso/exchange') {
      user = /^platform-([ab])$/u.exec(body?.access_token ?? '')?.[1]
      if (!user || body.expected_user_id !== `user-${user}`) { send(401, { error: 'Wrong platform user' }); return }
      const token = `fixture.${Buffer.from(JSON.stringify({ sub: user, exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url')}.signature`
      send(200, { success: true, token, refresh_token: `refresh-${user}` })
      return
    }
    if (!user && request.headers.authorization?.startsWith('Bearer fixture.')) {
      user = JSON.parse(Buffer.from(request.headers.authorization.split('.')[1], 'base64url').toString()).sub
    }
    if (!['a', 'b'].includes(user)) { send(401, { error: 'Invalid credential' }); return }
    assert.equal(url.searchParams.has('resource_urls'), false, 'Default internal handles do not request public file URLs')
    requests.push({ user, method: request.method, path: url.pathname, body, tenant: request.headers['x-tenant-id'] })
    const selectedKB = request.headers.authorization ? `kb-${user}-shared` : `kb-${user}`
    if (body?.knowledge_base_ids?.includes('forbidden')) { send(403, { error: 'Knowledge base access denied' }); return }
    if (url.pathname === '/api/v1/knowledge-bases') {
      send(200, { data: [{ id: `kb-${user}`, name: `Policies ${user}`, description: 'Backup policies' }] })
    } else if (url.pathname === '/api/v1/shared-knowledge-bases') {
      send(200, { data: [{ knowledge_base: { id: `kb-${user}-shared`, name: `Shared policies ${user}`,
        capabilities: { wiki: true, vector: true, keyword: true } }, permission: 'viewer' }] })
    } else if (url.pathname === `/api/v1/knowledge-bases/${selectedKB}/knowledge`) {
      send(200, { data: [{ id: 'doc-backups', knowledge_base_id: selectedKB, title: 'Backup policy',
        parse_status: 'completed', description: text }], total: 1, page: 1, page_size: 8 })
    } else if (url.pathname === `/api/v1/knowledge-bases/${selectedKB}/files`) {
      assert.equal(url.searchParams.get('file_path'), imageHandle)
      if (imageRevoked) { send(403, { error: 'The share was revoked' }); return }
      response.writeHead(200, { 'content-type': 'image/png' })
      response.end(imageBytes)
    } else if (url.pathname === '/api/v1/knowledge-search') {
      assert.deepEqual(body.knowledge_base_ids, [selectedKB])
      send(200, { data: [chunk] })
    } else if (url.pathname === '/api/v1/wiki-search') {
      assert.ok(request.headers.authorization?.startsWith('Bearer fixture.'))
      assert.deepEqual(body.knowledge_base_ids, [selectedKB])
      send(200, { success: true, data: [{ id: 'wiki-backup-retention', knowledge_base_id: selectedKB,
        slug: 'concept/backup-retention', title: 'Backup retention', summary: text }] })
    } else if (url.pathname === `/api/v1/knowledgebase/${selectedKB}/wiki/pages/concept/backup-retention`) {
      assert.ok(request.headers.authorization?.startsWith('Bearer fixture.'))
      send(200, { knowledge_base_id: selectedKB, slug: 'concept/backup-retention', title: 'Backup retention',
        content: text, source_refs: ['doc-backups|Backup policy'] })
    } else if (url.pathname === '/api/v1/knowledge/search') {
      send(200, { data: [] })
    } else if (url.pathname === '/api/v1/knowledge/doc-backups') {
      send(200, { data: { id: 'doc-backups', knowledge_base_id: selectedKB, title: 'Backup policy', description: 'Retention policy' } })
    } else if (url.pathname === '/api/v1/chunks/doc-backups') {
      send(200, { data: [chunk], total: 1, page: 1, page_size: 30 })
    } else if (url.pathname === '/api/v1/sessions') {
      send(200, { data: { id: `answer-${user}` } })
    } else if (url.pathname === `/api/v1/knowledge-chat/answer-${user}`) {
      assert.deepEqual(body.knowledge_base_ids, [selectedKB])
      response.writeHead(200, { 'content-type': 'text/event-stream' })
      for (const event of [
        { response_type: 'answer', content: text },
        { response_type: 'references', knowledge_references: [chunk] },
        { response_type: 'complete' },
      ]) response.write(`data: ${JSON.stringify(event)}\n\n`)
      response.end()
    } else { send(404, { error: 'Unknown fixture route' }) }
  })().catch(error => { response.destroy(error) })
})
backend.listen(0, '127.0.0.1')
await once(backend, 'listening')
const baseUrl = `http://127.0.0.1:${backend.address().port}`

async function probe(user, installed = false, sso = false) {
  const home = join(root, user, 'dsh-home')
  const workspace = join(root, user, 'workspace')
  await mkdir(workspace, { recursive: true })
  const patch = join(root, user, 'observer.patch.yml')
  await writeFile(patch, JSON.stringify([{ insert: [{ id: 'weknora-observer',
    name: pathToFileURL(join(directory, 'tests/weknora-observer.mjs')).href }] }]))
  const owner = serviceOwner()
  let logs = '', timer, firstPrompt
  const environment = {
    ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !/(?:KEY|SECRET|TOKEN|PASSWORD|^WEKNORA_)/iu.test(name))),
    HOME: join(root, user), DSH_HOME: home, DSH_DEFAULT_WORKSPACE: workspace, DSH_WORKSPACE_ROOT: join(root, user),
    DSH_TELEMETRY_DISABLED: '1', WEKNORA_BASE_URL: baseUrl, WEKNORA_API_KEY: `smoke-user-${user}`,
    WEKNORA_TENANT_ID: `tenant-${user}`,
  }
  if (sso) {
    delete environment.WEKNORA_API_KEY
    environment.DSH_PLATFORM_USER_ID = `user-${user}`
  } else delete environment.DSH_PLATFORM_USER_ID
  delete environment.DSH_PUBLIC_AUTHORITY
  delete environment.VITEST
  const child = owner.start(process.execPath, [join(repository, 'apps/cli/lib/bin.js'),
    '--profile', 'web', '--patch', patch, '--host', '127.0.0.1', '--port', '0', '--no-open'],
  { cwd: workspace, env: environment, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] })
  const completion = new Promise(resolve => child.once('close', (code, signal) => { resolve({ code, signal }) }))
  try {
    const result = await new Promise((resolve, reject) => {
      let sent = false
      timer = setTimeout(() => reject(new Error('WeKnora Web probe did not finish')), 90_000)
      owner.signal.addEventListener('abort', () => reject(owner.signal.reason), { once: true })
      const remember = part => {
        logs = (logs + part.toString()).slice(-48_000)
        if (!sent && /dsh web: http:\/\//u.test(logs)) {
          sent = true
          void (async () => {
            if (sso) {
              const printed = /dsh web: (http:\/\/[^\s]+)/u.exec(logs)[1]
              const origin = new URL(printed).origin
              const imageURL = `${origin}/api/zhishu-knowledge/image?${new URLSearchParams({
                kb: `kb-${user}-shared`, ref: imageHandle, load: '1',
              })}`
              const anonymous = await fetch(`${origin}/api/zhishu-knowledge/auth`)
              assert.equal(anonymous.status, 401, 'SSO handoff requires the native Host owner')
              await anonymous.arrayBuffer()
              assert.equal((await fetch(imageURL)).status, 401, 'Knowledge images require the native Host owner')
              const login = await fetch(printed, { redirect: 'manual' })
              const cookie = login.headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
              await login.arrayBuffer()
              assert.notEqual(cookie, '')
              const index = await fetch(`${origin}/`, { headers: { cookie } })
              assert.equal(index.status, 200)
              assert.doesNotMatch(await index.text(), /__DSH_WEKNORA_DESKTOP_URL__/u,
                'Browser Web pages resolve knowledge from their own origin')
              const response = await fetch(`${origin}/api/zhishu-knowledge/auth`, {
                method: 'POST', headers: { cookie, origin, 'content-type': 'application/json' },
                body: JSON.stringify({ access_token: `platform-${user}`, user_id: `user-${user}` }),
              })
              assert.equal(response.status, 200)
              assert.deepEqual(await response.json(), { mode: 'sso', authenticated: true })
              const image = await fetch(imageURL, { headers: { cookie } })
              assert.equal(image.status, 200)
              assert.equal(image.headers.get('cache-control'), 'private, no-store')
              assert.deepEqual(Buffer.from(await image.arrayBuffer()), imageBytes)
              imageRevoked = true
              const revoked = await fetch(imageURL, { headers: { cookie } })
              assert.equal(revoked.status, 403)
              assert.equal(await revoked.text(), '')
              imageRevoked = false
            }
            child.send({ command: 'weknora-probe', workspace, knowledgeBaseId: sso ? `kb-${user}-shared` : `kb-${user}`,
              sessionId: installed ? 'weknora-smoke-installed' : sso ? 'weknora-smoke-sso' : 'weknora-smoke' },
              error => { if (error) reject(error) })
          })().catch(reject)
        }
      }
      child.stdout.on('data', remember)
      child.stderr.on('data', remember)
      child.on('message', message => {
        if (message.knowledgePrompt && firstPrompt === undefined) firstPrompt = message.knowledgePrompt
        if (message.error) reject(new Error(message.error))
        else if (message.weknora) resolve(message.weknora)
      })
    })
    assert.equal(result.unloaded, true)
    assert.equal(result.selectionRequired, !installed)
    const sections = firstPrompt.messages.flatMap(message => message.source?.kind === 'runtime-context'
      ? message.source.sections ?? [] : [])
    const language = sections.findIndex(section => section.name === 'zhishu:reply-language')
    assert.ok(language >= 0, 'every Web profile includes the reply preference')
    if (!installed) {
      const knowledge = sections.findIndex(section => section.name === 'knowledge:selected')
      assert.ok(knowledge >= 0 && knowledge < language, 'the language rule follows the selected knowledge')
    }
    assert.equal(JSON.stringify(result).includes(`smoke-user-${user}`), false, 'Credentials never reach the transcript')
    if (process.env.DSH_KNOWLEDGE_PROMPT_CAPTURE_DIRECTORY) {
      const destination = process.env.DSH_KNOWLEDGE_PROMPT_CAPTURE_DIRECTORY
      await mkdir(destination, { recursive: true })
      await writeFile(join(destination, `${user}-${installed ? 'owned' : sso ? 'sso' : 'managed'}.json`), JSON.stringify(firstPrompt))
    }
    const manifest = JSON.parse(await readFile(join(home, 'profiles/web/package.json'), 'utf8'))
    if (!installed) {
      assert.equal(manifest.dependencies?.['@wxg-prc-cpg/dsh-weknora'], undefined)
      assert.equal(manifest.dsh.profile.bundles.includes('@wxg-prc-cpg/dsh-weknora'), false)
    } else assert.ok(result.startedBundles.includes('@wxg-prc-cpg/dsh-weknora'))
    return result
  } catch (error) {
    throw new Error(`WeKnora Web smoke failed: ${logs.replace(/([?&]token=)[\w-]+/gu, '$1<redacted>')}`, { cause: error })
  } finally {
    clearTimeout(timer)
    await owner.close()
    const stopped = await completion
    assert.equal(stopped.signal, null)
    assert.equal(stopped.code, 0)
  }
}

try {
  const first = await probe('a')
  await probe('b')
  await probe('b', false, true)
  assert.ok(requests.some(request => request.path === '/api/v1/knowledge-search'
    && request.body?.knowledge_base_ids?.includes('kb-b-shared')))
  assert.ok(requests.some(request => request.path === '/api/v1/wiki-search'
    && request.body?.knowledge_base_ids?.includes('kb-b-shared')))
  assert.ok(requests.some(request => request.path === '/api/v1/knowledgebase/kb-b-shared/wiki/pages/concept/backup-retention'
    && request.method === 'GET'))
  for (const user of ['a', 'b']) {
    assert.ok(requests.some(request => request.user === user && request.path === '/api/v1/knowledge-search'))
    assert.ok(requests.filter(request => request.user === user).every(request => request.tenant === `tenant-${user}`))
  }
  const path = join(root, 'a/dsh-home/profiles/web/package.json')
  const manifest = JSON.parse(await readFile(path, 'utf8'))
  manifest.dsh.profile.bundles.push('@wxg-prc-cpg/dsh-weknora')
  await writeFile(path, JSON.stringify(manifest))
  await probe('a', true)
  console.log(JSON.stringify({ plugin: '@wxg-prc-cpg/dsh-weknora', tools: first.names,
    agentConversation: true, independentCredentials: true, profileInstallRequired: false,
    installedBundleDeduplicated: true, platformSSO: true, ownerOnlyHandoff: true, sharedKnowledgeSelection: true,
    forbiddenScopeRejected: true, explicitSessionSelection: true, unloadRemovesTools: true }))
} finally {
  backend.closeAllConnections()
  await new Promise((resolve, reject) => backend.close(error => error ? reject(error) : resolve()))
  await rm(root, { recursive: true, force: true })
}
