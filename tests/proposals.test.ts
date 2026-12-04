import { describe, expect, it } from 'vitest'
import type { CorrectionProposal } from '../src/domain/aiCleanup'
import { canResend, myProposals, proposalStatusText, proposalUnread, unappliedItems } from '../src/domain/proposals'

const item = (slot: number) => ({ slots: [slot], before: { group_project_id: null, label: 'x', work_type_id: null, description: '' }, after: { group_project_id: null, label: 'y', work_type_id: null, description: '' }, reason: '' })
const p = (id: string, x: Partial<CorrectionProposal>): CorrectionProposal => ({
  id,
  owner_id: 'me',
  author_id: 'boss',
  work_date: '2026-12-03',
  items: [item(18), item(19), item(20)],
  note: '',
  by_ai: false,
  status: 'open',
  applied: null,
  created_at: '2026-12-03T09:00:00Z',
  answered_at: null,
  answer_note: '',
  resent_from: null,
  author_read_at: null,
  ...x,
})

describe('TimeLog 수정 제안 (2026-12-04, 0036)', () => {
  it('says 거절 when no line was applied', () => {
    expect(proposalStatusText(p('a', {}))).toBe('기다리는 중')
    expect(proposalStatusText(p('a', { status: 'answered', applied: [] }))).toBe('거절')
    expect(proposalStatusText(p('a', { status: 'answered', applied: [1] }))).toBe('1/3줄 적용')
    expect(proposalStatusText(p('a', { status: 'answered', applied: [0, 1, 2] }))).toBe('모두 적용')
  })

  it('asks again with the lines that were not applied, once, by the author', () => {
    const declined = p('a', { status: 'answered', applied: [1] })
    expect(unappliedItems(declined).map((i) => i.slots[0])).toEqual([18, 20])
    expect(canResend(declined, 'boss', [declined])).toBe(true)
    expect(canResend(declined, 'me', [declined])).toBe(false)
    expect(canResend(declined, 'boss', [declined, p('b', { resent_from: 'a', author_id: 'boss' })])).toBe(false)
    expect(canResend(p('c', { status: 'answered', applied: [0, 1, 2] }), 'boss', [])).toBe(false)
    expect(canResend(p('d', {}), 'boss', [])).toBe(false)
  })

  it('is unread for the person while open, for the author until they open the answer (answers before 0036 are read)', () => {
    expect(proposalUnread(p('a', {}), 'me')).toBe(true)
    expect(proposalUnread(p('a', {}), 'boss')).toBe(false)
    expect(proposalUnread(p('a', { status: 'answered', applied: [] }), 'boss')).toBe(true)
    expect(proposalUnread(p('a', { status: 'answered', applied: [], author_read_at: '2026-12-04T00:00:00Z' }), 'boss')).toBe(false)
    expect(proposalUnread(p('a', { status: 'answered', applied: [], author_read_at: undefined }), 'boss')).toBe(false)
    expect(proposalUnread(p('a', { status: 'answered', applied: [] }), 'me')).toBe(false)
  })

  it('lists mine — what needs a look first, then the newest', () => {
    const list = [
      p('old', { status: 'answered', applied: [0], answered_at: '2026-12-03T10:00:00Z', author_read_at: '2026-12-03T11:00:00Z' }),
      p('other', { owner_id: 'v', author_id: 'w' }),
      p('mine-sent', { owner_id: 'v', author_id: 'me', status: 'answered', applied: [], answered_at: '2026-12-04T08:00:00Z' }),
      p('to-me', { created_at: '2026-12-02T09:00:00Z' }),
    ]
    expect(myProposals(list, 'me').map((x) => x.id)).toEqual(['mine-sent', 'to-me', 'old'])
  })
})
