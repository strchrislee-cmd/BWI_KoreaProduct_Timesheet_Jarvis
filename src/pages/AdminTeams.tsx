import { MessageSquare } from 'lucide-react'
import { useState } from 'react'
import { confirmThen } from '../components/confirm'
import { Button, Card, ErrorNote } from '../components/ui'
import { useStore } from '../data/StoreContext'
import { useAsync } from '../lib/hooks'

/**
 * Teams 알림 (admins, 2단계): the team channel's Workflows webhook address. Kept on the server; only
 * its last characters are shown here. Requests (new · answered · done · cancelled) are posted there.
 */
export function AdminTeams() {
  const { store } = useStore()
  const hint = useAsync(() => store.teamsWebhookHint(), [store])
  const [url, setUrl] = useState('')
  const [note, setNote] = useState<string | null>(null)
  const [error, setError] = useState<Error | null>(null)
  async function run(fn: () => Promise<string>) {
    setError(null)
    setNote(null)
    try {
      setNote(await fn())
      hint.reload()
    } catch (e) {
      setError(e as Error)
    }
  }
  return (
    <Card title={<span className="flex items-center gap-2"><MessageSquare size={18} /> Teams 알림</span>}>
      <div className="space-y-2 text-sm">
        <p>
          지금 주소: <b data-testid="teams-hint">{hint.data ?? '없음'}</b>
        </p>
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            void run(async () => {
              if (!/^https:\/\//i.test(url.trim())) throw new Error('https:// 로 시작하는 Workflows 주소를 넣어 주세요')
              await store.setTeamsWebhook(url)
              setUrl('')
              return '저장했습니다'
            })
          }}
        >
          <input aria-label="Teams webhook URL" type="password" autoComplete="off" className="field min-w-[18rem] flex-1 !py-1.5" placeholder="https://… (Teams Workflows 웹후크 주소)" value={url} onChange={(e) => setUrl(e.target.value)} />
          <Button type="submit" disabled={!url.trim()}>
            저장
          </Button>
          {hint.data && (
            <Button
              type="button"
              variant="danger"
              onClick={() =>
                confirmThen({ title: 'Teams 웹후크 주소를 지울까요?', message: 'Teams 알림이 멈춥니다.', confirm: '지우기' }, () => run(async () => (await store.setTeamsWebhook(null), '지웠습니다')))
              }
            >
              지우기
            </Button>
          )}
          <Button type="button" variant="outline" disabled={!hint.data} onClick={() => void run(async () => {
            const out = await store.notifyTeams('test')
            return out.sent ? '시험 메시지를 보냈습니다. 채널을 확인하세요.' : `보내지 않음: ${out.reason ?? ''}`
          })}>
            시험 메시지
          </Button>
        </form>
        {note && (
          <p className="text-xs text-muted" role="status" data-testid="teams-note">
            {note}
          </p>
        )}
        <ErrorNote error={error} />
        <ol className="list-decimal space-y-0.5 rounded-control bg-black/[0.04] py-2 pl-8 pr-3 text-xs text-muted">
          <li>Teams에서 알림을 받을 채널의 ··· → <b>Workflows</b>.</li>
          <li>"<b>웹후크 요청이 수신되면 채널에 게시</b>"(Post to a channel when a webhook request is received) 템플릿을 고르고 만들기.</li>
          <li>마지막에 나오는 주소(https://…)를 복사해 위에 붙여 넣고 저장 → 시험 메시지로 확인.</li>
        </ol>
        <p className="text-xs text-muted">주소는 서버에만 저장되고, 화면에는 끝 6자리만 보입니다. 이 주소를 가진 사람은 그 채널에 글을 올릴 수 있으니 다른 곳에 붙여 넣지 마세요.</p>
      </div>
    </Card>
  )
}
