import Anthropic from '@anthropic-ai/sdk'
import { AI_MODEL } from '../../src/domain/aiCleanup.js'
import type { ModelAnswer, ModelRequest } from './aiCleanupCore.js'

/** Claude with the company key: structured JSON, low effort (a small, simple job). */
export async function callModel(key: string, req: ModelRequest, timeout = 25_000): Promise<ModelAnswer> {
  const client = new Anthropic({ apiKey: key, maxRetries: 1, timeout })
  try {
    const msg = await client.messages.create({
      model: AI_MODEL,
      max_tokens: 16000,
      system: req.system,
      output_config: { effort: 'low', format: { type: 'json_schema', schema: req.schema } },
      messages: [{ role: 'user', content: req.user }],
    })
    const u = msg.usage
    const input_tokens = u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0)
    if (msg.stop_reason === 'refusal') return { json: null, refused: true, input_tokens, output_tokens: u.output_tokens }
    const text = msg.content.find((b) => b.type === 'text')
    let json: unknown = null
    try {
      json = text && text.type === 'text' ? JSON.parse(text.text) : null
    } catch {
      json = null
    }
    return { json, refused: false, input_tokens, output_tokens: u.output_tokens }
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) throw new Error('AI 키가 올바르지 않습니다. 관리자에게 알려 주세요.')
    if (e instanceof Anthropic.RateLimitError) throw new Error('AI 요청이 많습니다. 잠시 후 다시 해 주세요.')
    if (e instanceof Anthropic.APIConnectionError) throw new Error('AI에 연결하지 못했습니다. 잠시 후 다시 해 주세요.')
    if (e instanceof Anthropic.APIError) throw new Error(`AI 오류가 났습니다 (${e.status ?? '?'}). 잠시 후 다시 해 주세요.`)
    throw e
  }
}
