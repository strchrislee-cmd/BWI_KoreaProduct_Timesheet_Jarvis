// Server push for the 30-minute reminder (2026-11-30). This browser subscribes with the server's public key
// (GET /api/push?action=key) and saves the subscription (save_push_subscription, DB 0022); every :00 / :30 the
// server sends the reminder (api/push.ts) and public/sw.js shows it — even while the TeamEmbedded tab sleeps
// or is closed, as long as the browser runs. Supabase mode only.
import type { DataStore } from '../data/store'
import { registerNotifyWorker } from './desktopNotify'

export type PushState = { state: 'on' } | { state: 'off'; reason: string } | { state: 'error'; message: string }

export const pushSupported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && typeof Notification !== 'undefined'

/** base64url → bytes (the public key's format) */
function keyBytes(s: string): Uint8Array<ArrayBuffer> {
  const raw = atob((s + '='.repeat((4 - (s.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'))
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

const sameKey = (sub: PushSubscription, key: Uint8Array) => {
  const k = sub.options.applicationServerKey
  if (!k) return false
  const a = new Uint8Array(k)
  return a.length === key.length && a.every((v, i) => v === key[i])
}

let last: Promise<PushState> | null = null

/** Subscribe this browser once per page load (`force`: again, e.g. from Settings). Never throws. */
export function ensurePush(store: DataStore, force = false): Promise<PushState> {
  if (!last || force) last = subscribe(store).catch((e: Error) => ({ state: 'error', message: e.message }) as PushState)
  return last
}

async function subscribe(store: DataStore): Promise<PushState> {
  if (store.mode !== 'supabase') return { state: 'off', reason: '데모 모드에는 서버 알림이 없습니다' }
  if (!pushSupported()) return { state: 'off', reason: '이 브라우저는 서버 알림(웹 푸시)을 지원하지 않습니다' }
  if (Notification.permission !== 'granted') return { state: 'off', reason: '브라우저 알림 권한이 필요합니다' }
  const reg = await registerNotifyWorker()
  if (!reg) return { state: 'off', reason: '서비스 워커를 쓸 수 없습니다' }
  const res = await fetch('/api/push?action=key')
  const body = (await res.json().catch(() => ({}))) as { publicKey?: string; error?: string }
  if (!res.ok || !body.publicKey) throw new Error(body.error ?? `서버 알림 키를 받지 못했습니다 (${res.status})`)
  const key = keyBytes(body.publicKey)
  let sub = await reg.pushManager.getSubscription()
  if (sub && !sameKey(sub, key)) {
    await sub.unsubscribe()
    sub = null
  }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
  const json = sub.toJSON()
  await store.savePushSubscription({ endpoint: sub.endpoint, p256dh: json.keys?.p256dh ?? '', auth: json.keys?.auth ?? '', user_agent: navigator.userAgent.slice(0, 200) })
  return { state: 'on' }
}

/** this browser's subscription address, if any (to forget it on sign-out) */
export async function currentPushEndpoint(): Promise<string | null> {
  if (!pushSupported()) return null
  const reg = await navigator.serviceWorker.getRegistration()
  return (await reg?.pushManager.getSubscription())?.endpoint ?? null
}
