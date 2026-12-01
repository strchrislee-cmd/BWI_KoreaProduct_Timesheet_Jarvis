import { useEffect, useState } from 'react'
import { readPrefs } from '../data/preferences'
import { useStore } from '../data/StoreContext'
import { todayLocal } from '../domain/time'
import { LIQUID_FILTER_ID, REFRACTION_MAP, supportsRefraction } from '../lib/liquidGlass'
import { applyFont } from '../lib/fonts'
import { PANEL_OPACITY_DEFAULT, applyPanelOpacity } from '../lib/panelOpacity'
import { FlowCanvas } from './FlowCanvas'

/** the background flows again this long after the last scroll */
const SCROLL_IDLE_MS = 200

export const BACKGROUND_CHANGED = 'timecrumbs:background'

interface Photo {
  url: string
  author: string
  authorUrl: string
  photoUrl: string
}

/** Today's Unsplash photo from /api/background, or null when not configured / unreachable. */
export async function fetchDailyPhoto(): Promise<Photo | null> {
  try {
    const res = await fetch('/api/background')
    if (!res.ok) return null
    const body = (await res.json()) as { configured?: boolean; url?: string } & Partial<Photo>
    return body.configured && body.url ? (body as Photo) : null
  } catch {
    return null
  }
}

/**
 * Full-screen background behind the glass UI: a random gradient (new every day unless a
 * pattern was pinned, flowing unless turned off), today's Unsplash photo, or the user's
 * uploaded photo. Also applies the UI style (blur / liquid glass) to the page.
 */
export function BackgroundLayer() {
  const { store, user } = useStore()
  const prefs = readPrefs(user?.preferences ?? {})
  const mode = user ? prefs.background.mode : 'gradient'
  const uiStyle = user ? prefs.uiStyle : 'blur'
  const font = user ? prefs.font : 'pretendard'
  const panelOpacity = user ? prefs.panelOpacity[uiStyle] : PANEL_OPACITY_DEFAULT[uiStyle]
  const [upload, setUpload] = useState<string | null>(null)
  const [photo, setPhoto] = useState<Photo | null>(null)
  const [tick, setTick] = useState(0)
  const [hidden, setHidden] = useState(() => typeof document !== 'undefined' && document.hidden)
  /** scrolling now (any scroll area): the flowing background holds still, so the blurred panels need not be redrawn twice per frame (2026-12-01) */
  const [scrolling, setScrolling] = useState(false)

  useEffect(() => {
    const h = () => setTick((t) => t + 1)
    const v = () => setHidden(document.hidden)
    window.addEventListener(BACKGROUND_CHANGED, h)
    document.addEventListener('visibilitychange', v)
    return () => {
      window.removeEventListener(BACKGROUND_CHANGED, h)
      document.removeEventListener('visibilitychange', v)
    }
  }, [])

  useEffect(() => {
    let t = 0
    const onScroll = () => {
      setScrolling(true)
      window.clearTimeout(t)
      t = window.setTimeout(() => setScrolling(false), SCROLL_IDLE_MS)
    }
    // scroll events do not bubble: listen in the capture phase to hear every scroll area
    document.addEventListener('scroll', onScroll, { capture: true, passive: true })
    return () => {
      document.removeEventListener('scroll', onScroll, { capture: true })
      window.clearTimeout(t)
    }
  }, [])

  useEffect(() => applyFont(font), [font])

  useEffect(() => applyPanelOpacity(uiStyle, panelOpacity), [uiStyle, panelOpacity])

  useEffect(() => {
    const root = document.documentElement
    root.dataset.ui = uiStyle
    root.dataset.refraction = supportsRefraction() ? 'on' : 'off'
  }, [uiStyle])

  useEffect(() => {
    if (mode !== 'upload' || !user) return
    let alive = true
    store.getBackground(user.id).then(
      (img) => alive && setUpload(img),
      () => alive && setUpload(null),
    )
    return () => {
      alive = false
    }
  }, [mode, user, store, tick])

  useEffect(() => {
    if (mode !== 'unsplash') return
    let alive = true
    void fetchDailyPhoto().then((p) => alive && setPhoto(p))
    return () => {
      alive = false
    }
  }, [mode])

  const image = mode === 'upload' ? upload : mode === 'unsplash' ? photo?.url : null

  return (
    <>
      {image ? (
        <div
          aria-hidden
          data-testid="app-background"
          data-mode={mode}
          className="fixed inset-0 -z-10"
          style={{ backgroundImage: `url("${image}")`, backgroundSize: 'cover', backgroundPosition: 'center' }}
        />
      ) : (
        <FlowCanvas
          testId="app-background"
          className="fixed inset-0 -z-10 h-full w-full"
          seed={prefs.background.seed ?? todayLocal()}
          speed={prefs.background.speed}
          animate={!user || prefs.background.animate}
          paused={hidden || scrolling}
          scale={0.4}
        />
      )}
      <div aria-hidden className="fixed inset-0 -z-10 bg-white/20" />
      {uiStyle === 'liquid' && (
        <svg aria-hidden width="0" height="0" className="absolute">
          <filter id={LIQUID_FILTER_ID} x="0" y="0" width="1" height="1" primitiveUnits="objectBoundingBox" colorInterpolationFilters="sRGB">
            <feImage href={REFRACTION_MAP} x="0" y="0" width="1" height="1" preserveAspectRatio="none" result="map" />
            <feDisplacementMap in="SourceGraphic" in2="map" scale="0.08" xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </svg>
      )}
      {mode === 'unsplash' && photo && (
        <p className="glass fixed bottom-2 right-3 z-10 rounded-chip px-3 py-1 text-[11px] text-muted">
          Photo by{' '}
          <a href={photo.authorUrl} target="_blank" rel="noreferrer" className="underline">
            {photo.author}
          </a>{' '}
          on{' '}
          <a href={photo.photoUrl} target="_blank" rel="noreferrer" className="underline">
            Unsplash
          </a>
        </p>
      )}
    </>
  )
}
