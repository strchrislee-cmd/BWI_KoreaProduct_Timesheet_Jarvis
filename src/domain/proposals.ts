// TimeLog 수정 제안 (2026-12-04, 0036): the person answers with a reason; the author sees 거절 with it and asks again
// (the lines that were not applied, with a reason of their own). Unread: for the person, an open proposal to them;
// for the author, an answer they have not opened.
import type { CorrectionProposal, ProposalItem } from './aiCleanup'

/** the lines the person did not apply */
export function unappliedItems(p: Pick<CorrectionProposal, 'items' | 'applied'>): ProposalItem[] {
  const applied = new Set(p.applied ?? [])
  return p.items.filter((_, i) => !applied.has(i))
}

/** 기다리는 중 · 모두 적용 · 1/3줄 적용 · 거절 */
export function proposalStatusText(p: Pick<CorrectionProposal, 'status' | 'items' | 'applied'>): string {
  if (p.status === 'open') return '기다리는 중'
  const n = (p.applied ?? []).length
  return n === p.items.length ? '모두 적용' : n ? `${n}/${p.items.length}줄 적용` : '거절'
}

/** the author may ask again: answered with lines left, and not asked again yet */
export function canResend(p: CorrectionProposal, me: string, all: readonly CorrectionProposal[]): boolean {
  return p.author_id === me && p.status === 'answered' && unappliedItems(p).length > 0 && !all.some((x) => x.resent_from === p.id)
}

/** needs a look: an open proposal to me, or an answer to mine I have not opened (before 0036 answers count as read) */
export const proposalUnread = (p: Pick<CorrectionProposal, 'owner_id' | 'author_id' | 'status' | 'author_read_at'>, me: string) =>
  (p.owner_id === me && p.status === 'open') || (p.author_id === me && p.status === 'answered' && p.author_read_at === null)

/** the proposals of the Home tab and the Requests tab: to me or by me, open ones to me first, then newest */
export function myProposals(list: readonly CorrectionProposal[], me: string): CorrectionProposal[] {
  return list
    .filter((p) => p.owner_id === me || p.author_id === me)
    .sort((a, b) => Number(proposalUnread(b, me)) - Number(proposalUnread(a, me)) || (b.answered_at ?? b.created_at).localeCompare(a.answered_at ?? a.created_at))
}
