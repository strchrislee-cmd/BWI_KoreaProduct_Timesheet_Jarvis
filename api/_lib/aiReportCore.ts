// POST /api/ai/report core: AI polishes a weekly report draft (2단계 주간 보고). Same switch, key and
// daily limit as AI 정리; the draft is the person's own rule-based summary, sent as text.
import { AI_MODEL, costUsd } from '../../src/domain/aiCleanup.js'

export interface PolishAnswer {
  text: string | null
  refused: boolean
  input_tokens: number
  output_tokens: number
}

export interface AiReportDeps {
  userId: string | null
  settings(): Promise<{ enabled: boolean; dailyLimit: number }>
  apiKey(): Promise<string | null>
  begin(user: string, owner: string, date: string, model: string, limit: number): Promise<number | null>
  finish(id: number, usage: { input_tokens: number; output_tokens: number; cost_usd: number }): Promise<void>
  release(id: number): Promise<void>
  usedToday(user: string): Promise<number>
  callModel(key: string, req: { system: string; user: string }): Promise<PolishAnswer>
}

type Out = { status: number; body: { text: string; remaining: number } | { error: string } }

export const REPORT_SYSTEM = `You polish a weekly work report draft for a Korean engineering team.
Keep every fact exactly: names, hours, Task IDs (T-0000), dates, numbers, project names and task names. Never add facts, guesses or praise.
Write concise Korean business style (개조식), keeping the same Markdown structure: the title, one section per person, and the 한 일 / 끝낸 일 / 요청 받은 일 / 오래 머문 일 subsections where present.
You may merge or reorder bullets inside a section for readability. Return only the report.`

const DATE = /^\d{4}-\d{2}-\d{2}$/

export async function aiReportCore(body: Record<string, unknown>, deps: AiReportDeps): Promise<Out> {
  const user = deps.userId
  if (!user) return { status: 401, body: { error: '로그인이 필요합니다.' } }
  const draft = typeof body.draft === 'string' ? body.draft.trim() : ''
  if (!draft) return { status: 400, body: { error: '다듬을 초안이 없습니다.' } }
  if (draft.length > 20000) return { status: 400, body: { error: '초안이 너무 깁니다 (20,000자까지).' } }
  const week = typeof body.week === 'string' && DATE.test(body.week) ? body.week : new Date().toISOString().slice(0, 10)
  const settings = await deps.settings()
  if (!settings.enabled) return { status: 403, body: { error: 'AI가 꺼져 있습니다. 관리자에게 알려 주세요.' } }
  const key = await deps.apiKey()
  if (!key) return { status: 503, body: { error: 'AI 키가 아직 없습니다. 관리자에게 알려 주세요.' } }
  const id = await deps.begin(user, user, week, AI_MODEL, settings.dailyLimit)
  if (id === null) return { status: 429, body: { error: `오늘 AI ${settings.dailyLimit}회를 모두 썼습니다. 내일 다시 쓸 수 있습니다.` } }
  let answer: PolishAnswer
  try {
    answer = await deps.callModel(key, { system: REPORT_SYSTEM, user: draft })
  } catch (e) {
    await deps.release(id)
    return { status: 502, body: { error: (e as Error).message || 'AI에 연결하지 못했습니다.' } }
  }
  await deps.finish(id, { input_tokens: answer.input_tokens, output_tokens: answer.output_tokens, cost_usd: costUsd(answer.input_tokens, answer.output_tokens) })
  if (answer.refused || !answer.text?.trim()) return { status: 502, body: { error: 'AI가 이번 요청에 답하지 않았습니다. 잠시 후 다시 해 주세요.' } }
  return { status: 200, body: { text: answer.text.trim(), remaining: Math.max(0, settings.dailyLimit - (await deps.usedToday(user))) } }
}
