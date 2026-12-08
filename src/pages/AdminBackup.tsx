import { Download } from 'lucide-react'
import { useState } from 'react'
import { Button, Card, ErrorNote } from '../components/ui'
import { useStore } from '../data/StoreContext'
import { todayLocal } from '../domain/time'
import { downloadBlob } from '../lib/files'

/**
 * 백업 (admins): every record the admin can read, as one JSON file. Supabase's Free plan has no
 * downloadable automatic backups, so this is the copy to keep somewhere safe (company drive).
 */
export function AdminBackup() {
  const { store } = useStore()
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<string | null>(null)
  const [error, setError] = useState<Error | null>(null)

  async function download() {
    setBusy(true)
    setError(null)
    try {
      const backup = await store.exportBackup()
      const name = `teamembedded-backup-${todayLocal()}.json`
      downloadBlob(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }), name)
      // demo backups also hold single values (settings, empty ones as null): count only lists of records
      const rows = Object.values(backup.tables).reduce((n: number, t) => n + (Array.isArray(t) ? t.length : 0), 0)
      setDone(`${name} · 표 ${Object.keys(backup.tables).length}개 · ${rows}줄`)
    } catch (e) {
      setError(e as Error)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title={<span className="flex items-center gap-2"><Download size={18} /> 백업</span>}>
      <div className="space-y-2 text-sm">
        <p>모든 기록(사람, 프로젝트, 30분 기록, 칸반, 휴가, 요청, AI 사용 기록 등)을 JSON 파일 하나로 내려받습니다. AI 키와 초대 토큰은 들어가지 않습니다.</p>
        <Button onClick={() => void download()} disabled={busy}>
          <Download size={16} /> {busy ? '내려받는 중…' : '전체 데이터 내려받기 (JSON)'}
        </Button>
        {done && (
          <p className="text-xs text-muted" role="status" data-testid="backup-done">
            내려받음: {done}
          </p>
        )}
        <ErrorNote error={error} />
        <p className="rounded-control bg-black/[0.04] px-3 py-2 text-xs text-muted">
          매일 새벽 3시에 같은 내용이 자동으로 Supabase의 비공개 저장소(Storage → backups)에 쌓입니다(2026-12-08, 최근 7일 + 4주 동안 월요일). 그 저장소는 같은
          프로젝트 안에 있으니, 가끔(예: 매달) 여기서 내려받아 회사 드라이브에도 보관하세요. 무료 프로젝트는 7일 동안 사용이 적으면 일시 중지될 수 있습니다.
        </p>
      </div>
    </Card>
  )
}
