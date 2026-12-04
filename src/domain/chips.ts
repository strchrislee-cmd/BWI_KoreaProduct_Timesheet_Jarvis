/**
 * 칩 글자 수 (2026-12-04): every chip on the Home cards (Project · Type · 휴가 종류 · 소식 종류) and the Quick add Task
 * chips is as wide as this many 한글 characters; shorter names leave the rest empty, longer ones end in "…". One value
 * for the team (org_settings.chip_chars, 0034), set by admins in 관리. Name chips are always NAME_CHARS wide.
 */
export const CHIP_CHARS = 8
export const CHIP_MIN = 5
export const CHIP_MAX = 12
export const NAME_CHARS = 5

/** a whole number within CHIP_MIN–CHIP_MAX (anything else → CHIP_CHARS) */
export function clampChipChars(n: unknown): number {
  const v = Math.round(Number(n))
  if (!Number.isFinite(v)) return CHIP_CHARS
  return Math.min(CHIP_MAX, Math.max(CHIP_MIN, v))
}

/** the CSS variable the chips read their width from */
export const CHIP_VAR = '--te-chip-chars'

/** put the team's value where the chips read it (the CSS variable on <html>) */
export function applyChipChars(n: unknown) {
  if (typeof document !== 'undefined') document.documentElement.style.setProperty(CHIP_VAR, String(clampChipChars(n)))
}
