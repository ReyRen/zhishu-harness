/** Default language for final replies in platform conversations. */
export const name = 'zhishu-reply-language'

/** Host registry shared by the Web and Desktop presets. */
export const inject = ['systemPrompt']

const guidance = '最终答复默认使用用户本轮提问的语言。用户用中文提问时，用简体中文回答。'
  + '请以用户自己的话为准，忽略系统附带的日期和语言标记、参考资料、日志及工具结果所用的语言。'
  + '用户明确指定的回复语言、翻译目标和输出格式优先。保留需要原样呈现的代码、命令、标识符和引文。'

/**
 * Keep the language preference in logged context even for complete personas.
 * @param ctx - Host context that owns the registration.
 */
export function apply(ctx) {
  ctx.effect(() => ctx.systemPrompt.context({
    name: 'zhishu:reply-language',
    order: 230,
    required: true,
    interpolate: false,
    text({ agent }) {
      if (!agent || agent.session.header.origin === 'subagent') return ''
      return guidance
    },
  }), 'zhishu: reply language')
}
