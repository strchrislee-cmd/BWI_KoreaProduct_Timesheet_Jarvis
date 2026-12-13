import Anthropic from '@anthropic-ai/sdk'
import type { VercelRequest, VercelResponse } from '@vercel/node'
import { callModel } from '../_lib/claude.js'
import { galaxyNightCore, type NightCard, type NightComment, type NightMoment, type NightPage, type NightProject, type WikiApi, type WikiRecord } from '../_lib/galaxyNightCore.js'
import { adminClient } from '../_lib/server.js'

type Res<T> = { data: T[] | null; error: { message: string } | null }

/** every row, 1000 per request (the API's limit) */
async function pages<T>(page: (from: number, to: number) => PromiseLike<Res<T>>): Promise<T[]> {
  const rows: T[] = []
  for (let at = 0; ; at += 1000) {
    const { data, error } = await page(at, at + 999)
    if (error) throw new Error(error.message)
    rows.push(...(data ?? []))
    if (!data || data.length < 1000) return rows
  }
}

/** a short reason for the admin's 지난 밤 line */
function why(e: unknown): Error {
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return new Error(`위키 저장소를 쓸 수 없습니다 (${e.status}). 키의 권한을 확인해 주세요.`)
  if (e instanceof Anthropic.APIError) return new Error(`위키 저장소 오류 (${e.status ?? '?'}): ${e.message.slice(0, 120)}`)
  return e as Error
}

/** the project wikis: Anthropic memory stores, one per project (beta API) */
function wikiApi(key: string): WikiApi {
  const stores = new Anthropic({ apiKey: key, maxRetries: 2, timeout: 20_000 }).beta.memoryStores
  const update = async (storeId: string, id: string, content: string) => (await stores.memories.update(id, { memory_store_id: storeId, content })).id
  return {
    createStore: async (p: NightProject) => {
      try {
        const s = await stores.create({
          name: `TeamEmbedded · ${p.name}`.slice(0, 255),
          description: `TeamEmbedded 프로젝트 위키: ${p.name}. moments/<Task ID>/<YYYY-MM>.md 파일은 그 Task의 모멘트(M1, M2 …) 원문을 달마다 모은 것이고, pages/<글 id>.md 파일은 위키 글과 댓글입니다 (앱이 매일 밤 다시 씁니다).`.slice(0, 1024),
          metadata: { app: 'TeamEmbedded', group_project_id: p.id },
        })
        return s.id
      } catch (e) {
        throw why(e)
      }
    },
    write: async (storeId, path, content, id) => {
      try {
        if (id) {
          try {
            return await update(storeId, id, content)
          } catch (e) {
            if (!(e instanceof Anthropic.NotFoundError)) throw e
          }
        }
        try {
          return (await stores.memories.create(storeId, { path, content })).id
        } catch (e) {
          if (!(e instanceof Anthropic.ConflictError)) throw e
          // the file is there but the record lost its id: find it and write over it
          for await (const m of stores.memories.list(storeId, { path_prefix: path.slice(0, path.lastIndexOf('/') + 1) })) {
            if (m.type === 'memory' && m.path === path) return await update(storeId, m.id, content)
          }
          throw e
        }
      } catch (e) {
        throw why(e)
      }
    },
    remove: async (storeId, id) => {
      try {
        await stores.memories.delete(id, { memory_store_id: storeId })
      } catch (e) {
        if (!(e instanceof Anthropic.NotFoundError)) throw why(e)
      }
    },
  }
}

/**
 * Galaxy 밤 작업 (2026-12-13): POST /api/galaxy/nightly from the database schedule (0045, header x-cron-secret).
 * See api/_lib/galaxyNightCore.ts.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' })
  const started = Date.now()
  try {
    const sb = adminClient()
    const must = <T>(r: { data: T | null; error: { message: string } | null }): T | null => {
      if (r.error) throw new Error(r.error.message)
      return r.data
    }
    const out = await galaxyNightCore(String(req.headers['x-cron-secret'] ?? ''), {
      now: new Date(),
      elapsed: () => Date.now() - started,
      // tagging starts nothing after 50 s, the wiki after 100 s; the function may run 180 s (vercel.json)
      budgetMs: 50_000,
      secret: async () => (must(await sb.rpc('get_push_setting', { p_key: 'cron_secret' })) as string | null) ?? null,
      settings: async () => {
        const s = must(await sb.from('org_settings').select('galaxy_ai_enabled, galaxy_ai_monthly_usd').eq('id', 1).single()) as { galaxy_ai_enabled: boolean; galaxy_ai_monthly_usd: number } | null
        return { enabled: !!s?.galaxy_ai_enabled, monthlyUsd: Number(s?.galaxy_ai_monthly_usd ?? 0) }
      },
      apiKey: async () => (must(await sb.rpc('get_ai_key')) as string | null) ?? null,
      costSince: async (iso) => {
        const rows = await pages<{ cost_usd: number }>((a, b) => sb.from('galaxy_ai_runs').select('cost_usd').eq('kind', 'tags').gte('created_at', iso).order('id').range(a, b))
        return rows.reduce((n, r) => n + Number(r.cost_usd), 0)
      },
      load: async () => {
        type Row = NightMoment & { card: { group_project_id: string | null } | null }
        const rows = await pages<Row>((a, b) =>
          sb.from('task_moments').select('id, card_id, author_id, title, body, images, tags, ai_tags, ai_tagged_at, created_at, edited_at, seq, content, card:kanban_cards(group_project_id)').order('id').range(a, b) as unknown as PromiseLike<Res<Row>>,
        )
        const wikis = await pages<WikiRecord>((a, b) => sb.from('galaxy_wikis').select('group_project_id, store_id, files').order('group_project_id').range(a, b))
        const wikiPages = await pages<NightPage>((a, b) => sb.from('wiki_pages').select('id, group_project_id, parent_id, author_id, title, body_text, created_at, updated_at').order('id').range(a, b))
        const comments = await pages<NightComment>((a, b) => sb.from('wiki_comments').select('id, page_id, author_id, body, created_at').order('id').range(a, b))
        const ids = [...new Set([...rows.map((r) => r.card?.group_project_id), ...wikis.map((w) => w.group_project_id), ...wikiPages.map((p) => p.group_project_id)].filter((x): x is string => !!x))]
        const authors = [...new Set([...rows, ...wikiPages, ...comments].map((r) => r.author_id))]
        const [cards, projects, people] = ids.length
          ? await Promise.all([
              pages<NightCard>((a, b) => sb.from('kanban_cards').select('id, group_project_id, label, work_type_id, description, project_no, task_no').in('group_project_id', ids).order('id').range(a, b)),
              pages<NightProject>((a, b) => sb.from('group_projects').select('id, name, id_code').in('id', ids).order('id').range(a, b)),
              pages<{ id: string; name: string }>((a, b) => sb.from('profiles').select('id, name').in('id', authors).order('id').range(a, b)),
            ])
          : [[], [], []]
        return { moments: rows.map(({ card: _c, ...m }) => m), cards, projects, people, wikis, pages: wikiPages, comments }
      },
      callModel: (key, r) => callModel(key, r, 40_000),
      saveTags: async (id, tags, at) => void must(await sb.from('task_moments').update({ ai_tags: tags, ai_tagged_at: at }).eq('id', id)),
      saveWiki: async (w) => void must(await sb.from('galaxy_wikis').upsert({ ...w, updated_at: new Date().toISOString() })),
      record: async (row) => void must(await sb.from('galaxy_ai_runs').insert(row)),
      wiki: wikiApi,
    })
    return res.status(out.status).json(out.body)
  } catch (e) {
    return res.status(500).json({ error: (e as Error).message })
  }
}
