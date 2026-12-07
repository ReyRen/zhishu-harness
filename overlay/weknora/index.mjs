/** Adapt the installed WeKnora tools to the platform user's verified SSO session. */
import { AgentToolRegistry } from '@deepseek-ai/dsh-tools/pipeline'
import { createTools, resolveConfig, WeknoraClient } from '@wxg-prc-cpg/dsh-weknora'
import { createKnowledgeRuntime } from './runtime.mjs'
import { AccessibleKnowledgeClient, installSelection, knowledgeRequestID, SelectedKnowledgeClient, selectedArguments, SELECTION_KEY } from './selection.mjs'
import { executeKnowledgeTool, installKnowledgeContext, knowledgeTool, overviewTool } from './retrieval.mjs'
import { wikiReadTool } from './wiki.mjs'
import { KNOWLEDGE_IMAGE_ROUTE, knowledgeImageHandler } from './media.mjs'

export const inject = ['tools', 'connection', 'commands', 'sessionProjections', 'agents', 'systemPrompt']

/** Register an owner-authenticated handoff and keep the upstream tool implementations. */
export async function apply(ctx, config) {
  const resolved = resolveConfig({ resourceUrls: 'handle', ...config })
  // User profiles may configure tools, but cannot replace the Worker-assigned identity.
  const platformUserID = process.env.DSH_PLATFORM_USER_ID || undefined
  if (platformUserID && !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/u.test(platformUserID)) {
    throw new Error('DSH_PLATFORM_USER_ID must be the Worker-assigned user identifier')
  }
  if (process.env.DSH_PUBLIC_AUTHORITY?.startsWith('dsh-u-') && !platformUserID) {
    throw new Error('Worker must provide DSH_PLATFORM_USER_ID for platform knowledge authentication')
  }
  const route = '/api/zhishu-knowledge/auth'
  let transport
  if (resolved.apiKey) {
    if (platformUserID) throw new Error('Per-user platform runtimes require SSO, not shared WeKnora API keys')
    ctx.effect(() => ctx.connection.fetch.register({ path: route, methods: ['GET'], requestBody: 'buffered',
      async fetch() { return Response.json({ mode: 'api-key', authenticated: true }) },
    }))
    transport = resolved
  } else {
    const runtime = createKnowledgeRuntime({ ...resolved, platformUserID })
    ctx.effect(() => () => runtime.close(), 'weknora: close SSO transport')
    transport = await runtime.listen()
    ctx.effect(() => ctx.connection.fetch.register({ path: route, methods: ['GET', 'POST'], requestBody: 'buffered',
      fetch: request => runtime.handle(request),
    }), 'weknora: owner-only SSO handoff')
  }
  const proxied = { ...resolved, ...transport, tenantId: resolved.apiKey ? resolved.tenantId : undefined,
    resourceUrls: resolved.apiKey ? resolved.resourceUrls : 'handle' }
  ctx.effect(() => ctx.connection.fetch.register({ path: KNOWLEDGE_IMAGE_ROUTE, methods: ['GET'], requestBody: 'buffered',
    fetch: knowledgeImageHandler(proxied, resolved.knowledgeBaseIds),
  }), 'weknora: owner-only knowledge images')
  const selection = await installSelection(ctx, new AccessibleKnowledgeClient(proxied), resolved.knowledgeBaseIds)
  const run = (context, callback) => selection.run(context, (ids, signal, visible) => {
    const requestID = knowledgeRequestID(platformUserID, context.agent.id, context.callId)
    const config = { ...proxied, knowledgeBaseIds: ids, agentId: undefined }
    return callback(new SelectedKnowledgeClient(config, ids, requestID, visible), signal, config)
  })
  installKnowledgeContext(ctx, selection, resolved, run)
  const descriptions = {
    list_knowledge_bases: 'Show the knowledge bases explicitly selected by the user for this conversation.',
    search: 'Search only the user-selected knowledge bases and return passages with document references. Do not widen the scope. Empty results mean no evidence was found.',
    read_document: 'Read a document belonging to the user-selected knowledge bases, using its knowledge_id from retrieval.',
    ask: 'Ask WeKnora to compose a cited answer using only the user-selected knowledge bases. Uses a fresh scoped RAG session; custom agents, prior session IDs and web search are not allowed.',
  }
  const tools = new AgentToolRegistry()
  const toolNames = []
  const registerTool = (definition, label) => {
    toolNames.push(definition.name)
    ctx.effect(() => tools.register(definition), label)
  }
  for (const definition of createTools(new WeknoraClient(proxied), proxied)) {
    const selected = knowledgeTool({ ...definition,
      description: descriptions[definition.name.slice(resolved.toolPrefix.length + 1)] }, resolved)
    registerTool({ ...selected,
      execute(args, context) {
        return run(context, (client, signal, config) => {
          const current = createTools(client, config).find(tool => tool.name === definition.name)
          return executeKnowledgeTool(current, client, selectedArguments(args, client.knowledgeBaseIds), { ...context, signal }, config)
        })
      },
    }, `knowledge: ${definition.name}`)
  }
  registerTool(overviewTool(resolved, run), 'knowledge: overview')
  registerTool(wikiReadTool(resolved, run), 'knowledge: Wiki page reader')
  ctx.tools.include(tools)
  const sync = agent => { tools.set(agent, selection.selectionOf(agent).length > 0 ? toolNames : []) }
  ctx.effect(() => ctx.sessionProjections.onChanged((session, key) => {
    if (key !== SELECTION_KEY) return
    const agent = ctx.agents.get(session.id)
    if (agent?.session === session) sync(agent)
  }), 'knowledge: sync selected tools')
  ctx.on('agent/created', ({ agent }) => { sync(agent) })
  for (const agent of ctx.agents.list()) sync(agent)
}
