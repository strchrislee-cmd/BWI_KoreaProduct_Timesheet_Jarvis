// Body font choice (Settings → 화면 스타일 → 글꼴). Titles keep Bricolage Grotesque for Latin
// letters and use the chosen font for Hangul; times stay JetBrains Mono. Font files are bundled
// with the app and only downloaded when a font is chosen (or previewed in Settings).
// 2026-12-08: 에이투지체 (the default for everyone), Paperlogy and Freesentation — their @font-face rules are in
// src/assets/fonts/fonts.css (no loader needed: the browser fetches a weight when text uses it).

export type FontChoice = 'a2z' | 'pretendard' | 'paperlogy' | 'freesentation' | 'plex' | 'gowun' | 'myeongjo'

export const DEFAULT_FONT: FontChoice = 'a2z'

export const FONT_CHOICES: { value: FontChoice; label: string; desc: string; family: string }[] = [
  { value: 'a2z', label: '에이투지체', desc: '또렷한 고딕 (기본)', family: 'A2Z, sans-serif' },
  { value: 'pretendard', label: 'Pretendard', desc: '깔끔한 고딕', family: '"Pretendard Variable", Pretendard, sans-serif' },
  { value: 'paperlogy', label: 'Paperlogy', desc: '반듯한 기하학 고딕', family: 'Paperlogy, sans-serif' },
  { value: 'freesentation', label: 'Freesentation', desc: '발표 자료용 고딕 (처음 고를 때 조금 느림)', family: 'Freesentation, sans-serif' },
  { value: 'plex', label: 'IBM Plex Sans KR', desc: '단정한 업무용 고딕', family: '"IBM Plex Sans KR", sans-serif' },
  { value: 'gowun', label: '고운돋움', desc: '둥글고 부드러운 느낌', family: '"Gowun Dodum", sans-serif' },
  { value: 'myeongjo', label: '나눔명조', desc: '차분한 명조(세리프)', family: '"Nanum Myeongjo", serif' },
]

export const isFontChoice = (v: unknown): v is FontChoice => FONT_CHOICES.some((f) => f.value === v)

const loaders: Partial<Record<FontChoice, () => Promise<unknown>>> = {
  plex: () =>
    Promise.all([import('@fontsource/ibm-plex-sans-kr/400.css'), import('@fontsource/ibm-plex-sans-kr/600.css'), import('@fontsource/ibm-plex-sans-kr/700.css')]),
  gowun: () => import('@fontsource/gowun-dodum/400.css'),
  myeongjo: () => Promise.all([import('@fontsource/nanum-myeongjo/400.css'), import('@fontsource/nanum-myeongjo/700.css')]),
}

/** Make a font's files available (Pretendard and the bundled fonts in fonts.css are always declared). */
export function loadFont(font: FontChoice): Promise<unknown> {
  return loaders[font]?.() ?? Promise.resolve()
}

/** Switch the page's body font (see :root[data-font] in styles.css). */
export function applyFont(font: FontChoice): void {
  document.documentElement.dataset.font = font
  void loadFont(font)
}
